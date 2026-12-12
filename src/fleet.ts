import { vehicleModel } from "./appearance.ts";
import { readings, snapshot, savedFields } from "./snapshot.ts";
import type { Connection } from "./mqtt.ts";

const fields = [
  ...savedFields,
  "state",
  "since",
  "healthy",
  "is_user_present",
  "plugged_in",
  "charging_state",
  "charge_energy_added",
  "charger_actual_current",
  "charger_voltage",
  "charger_power",
  "time_to_full_charge",
  "is_climate_on",
  "is_preconditioning",
  "tpms_soft_warning_fl",
  "tpms_soft_warning_fr",
  "tpms_soft_warning_rl",
  "tpms_soft_warning_rr",
  "update_available",
  "update_version",
  "download_perc",
  "install_perc",
] as const;

type Field = (typeof fields)[number];
export type Values = Partial<Record<Field, string>>;
export type Tab = "vehicle" | "charge" | "climate" | "tires";
export type State = Connection | "setup" | "invalid";
export type Alert = "Complete" | "NoPower" | "unlocked";
export interface Car {
  id: string;
  data: Values;
  previous?: Values;
  lastSeen?: number;
  route?: { destination: string; minutes: number };
  activity?: { id: string; expiresAt: number; kind: NonNullable<ReturnType<typeof focus>> };
  unlockReminder?: ReturnType<typeof setTimeout> | "sent";
}

export function carName(car: Car) {
  const data = readings(car);
  return data.display_name || vehicleModel(data.model) || data.model || "Tesla #" + car.id;
}

function readRoute(value: string) {
  try {
    const route = JSON.parse(value);
    if (
      typeof route?.destination === "string" &&
      route.destination &&
      Number.isFinite(route.minutes_to_arrival) &&
      route.minutes_to_arrival >= 0
    )
      return { destination: route.destination, minutes: Math.ceil(route.minutes_to_arrival) };
  } catch {
    /* TeslaMate clears an inactive route with an empty message. */
  }
}

function inProgress(value?: string) {
  return Number(value) > 0 && Number(value) < 100;
}

export function update(d: Values) {
  if (d.state === "updating" || (d.update_available === "true" && inProgress(d.install_perc)))
    return "install";
  if (d.update_available === "true" && inProgress(d.download_perc)) return "download";
}

export function recent(car: Car) {
  return car.lastSeen !== undefined && Date.now() - car.lastSeen < 5 * 60000;
}

export function focus(car: Car) {
  const d = car.data;
  if (d.state === "asleep" || d.state === "offline" || d.healthy === "false") return;
  if (
    d.plugged_in !== "false" &&
    (d.charging_state === "NoPower" || d.charging_state === "Charging")
  )
    return d.charging_state;
  const mode = update(d);
  if (mode) return mode;
  if (d.state === "driving" && car.route) return "navigation";
  if (d.is_preconditioning === "true") return "climate";
  if (d.charging_state === "Complete" && d.plugged_in !== "false") return "Complete";
}

export function unattended(d: Values) {
  return d.locked === "false" && d.is_user_present === "false" && d.state === "online";
}

function cancelReminder(car: Car) {
  if (car.unlockReminder === undefined) return;
  if (car.unlockReminder !== "sent") clearTimeout(car.unlockReminder);
  car.unlockReminder = undefined;
}

function clearChangedAppearance(car: Car, value: string) {
  const old = car.data.model ?? car.previous?.model;
  if (!old || old === value) return;
  const model = vehicleModel(old);
  if (model && model === vehicleModel(value)) return;
  // On reconnect, new appearance topics can arrive before the new model.
  for (const source of car.data.model ? [car.data, car.previous] : [car.previous]) {
    delete source?.wheel_type;
    delete source?.exterior_color;
  }
}

export class Fleet {
  cars = new Map<string, Car>();
  state: State = "setup";
  selected = "";
  tab?: Tab;
  range = false;
  prefix: string;
  topics: string[];
  private filters = new Set<string>(fields);
  private accepts(key: string): key is Field | "active_route" {
    return this.filters.has(key);
  }
  constructor(
    namespace: string,
    navigation: boolean,
    private alert: (car: Car, reason: Alert) => void,
  ) {
    this.prefix = namespace ? "teslamate/" + namespace + "/cars/" : "teslamate/cars/";
    if (navigation) this.filters.add("active_route");
    this.topics = Array.from(this.filters, (key) => this.prefix + "+/" + key);
  }
  get car(): Car | undefined {
    return this.cars.get(this.selected) ?? this.cars.values().next().value;
  }
  reset(state: State) {
    this.state = state;
    for (const car of this.cars.values()) {
      cancelReminder(car);
      car.lastSeen = undefined;
      car.activity = undefined;
      car.route = undefined;
      if (state === "connected") {
        car.previous = snapshot(readings(car));
        car.data = {};
      }
    }
  }
  receive(topic: string, value: string, retained: boolean) {
    if (!topic.startsWith(this.prefix)) return;
    const parts = topic.slice(this.prefix.length).split("/");
    const [id, key] = parts;
    if (parts.length !== 2 || !/^\d+$/.test(id) || !this.accepts(key)) return;
    const car: Car = this.cars.get(id) ?? { id, data: {} };
    this.cars.set(id, car);
    const d = car.data;
    const prior = d.charging_state;
    if (key === "active_route") {
      car.route = readRoute(value);
    } else {
      if (key === "model") clearChangedAppearance(car, value);
      delete car.previous?.[key];
      if (value === "" || value === "nil") delete d[key];
      else d[key] = value;
    }

    // A replay may invalidate a pending alert but must never start one.
    if (d.healthy === "false" || !unattended(d)) cancelReminder(car);
    else if (
      !retained &&
      car.unlockReminder === undefined &&
      (key === "is_user_present" || key === "locked" || key === "state")
    ) {
      car.unlockReminder = setTimeout(() => {
        car.unlockReminder = "sent";
        this.alert(car, "unlocked");
      }, 120000);
    }
    if (retained) return;
    const now = Date.now();
    car.lastSeen = now;
    const kind = focus(car);
    if (kind !== car.activity?.kind) {
      car.activity =
        kind && ((kind !== "Complete" && kind !== "NoPower") || key === "charging_state")
          ? {
              id: id + "-" + kind + "-" + now,
              kind,
              expiresAt:
                now +
                (kind === "Complete" ? 30000 : kind === "NoPower" ? 60000 : 8 * 3600000 - 1000),
            }
          : undefined;
    }
    if (d.healthy === "false") return;
    if (
      key === "charging_state" &&
      prior === "Charging" &&
      (value === "Complete" || value === "NoPower")
    )
      this.alert(car, value);
  }
}
