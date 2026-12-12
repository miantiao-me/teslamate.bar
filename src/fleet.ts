import { observe, readRoute, type Session, type Trip } from "./journey.ts";
import { numeric } from "./format.ts";
import { unattendedOpen, openingFields } from "./openings.ts";
import { vehicleModel } from "./appearance.ts";
import { readings, snapshot, savedFields } from "./snapshot.ts";
import type { Connection } from "./mqtt.ts";

const fields = [
  ...savedFields,
  ...openingFields,
  "charger_phases",
  "charge_current_request",
  "charge_current_request_max",
  "scheduled_charging_start_time",
  "service_mode",
  "usable_battery_level",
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

type Field = (typeof fields)[number] | "geofence";
export type Values = Partial<Record<Field, string>>;
export type Tab = "vehicle" | "charge" | "climate" | "tires" | "trip";
export type State = Connection | "setup" | "invalid";
export type Alert = "Complete" | "NoPower" | "unlocked" | "open" | "tire";
export interface Car {
  id: string;
  data: Values;
  previous?: Values;
  lastSeen?: number;
  route?: ReturnType<typeof readRoute>;
  arrivalAt?: number;
  completionAt?: number;
  session?: Session;
  lastTrip?: Trip;
  activity?: { id: string; expiresAt: number; kind: NonNullable<ReturnType<typeof focus>> };
  reminders?: Partial<Record<"unlocked" | "open", ReturnType<typeof setTimeout> | "sent">>;
}

export function carName(car: Car) {
  const data = readings(car);
  return data.display_name || vehicleModel(data.model) || data.model || "Tesla #" + car.id;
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
  return (
    d.locked === "false" &&
    d.is_user_present === "false" &&
    d.state === "online" &&
    d.service_mode !== "true"
  );
}

function cancelReminder(car: Car, key: "unlocked" | "open") {
  const timer = car.reminders?.[key];
  if (timer === undefined) return;
  if (timer !== "sent") clearTimeout(timer);
  delete car.reminders?.[key];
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
    private options: { geofence?: boolean; attention?: boolean } = {},
  ) {
    this.prefix = namespace ? "teslamate/" + namespace + "/cars/" : "teslamate/cars/";
    if (navigation) this.filters.add("active_route");
    if (options.geofence) this.filters.add("geofence");
    this.topics = Array.from(this.filters, (key) => this.prefix + "+/" + key);
  }
  private connectedAt = 0;
  get needsHelp() {
    return this.state === "connected" && Date.now() - this.connectedAt >= 60000;
  }
  get car(): Car | undefined {
    return this.cars.get(this.selected) ?? this.cars.values().next().value;
  }
  reset(state: State) {
    this.state = state;
    if (state === "connected") this.connectedAt = Date.now();
    for (const car of this.cars.values()) {
      cancelReminder(car, "unlocked");
      cancelReminder(car, "open");
      car.session = undefined;
      car.arrivalAt = undefined;
      car.completionAt = undefined;
      car.lastSeen = undefined;
      car.activity = undefined;
      car.route = undefined;
      if (state === "connected") {
        car.previous = snapshot(readings(car));
        car.data = {};
      }
    }
  }
  private reminder(car: Car, kind: "unlocked" | "open", active: boolean, live: boolean) {
    if (!active || car.data.healthy === "false" || car.data.service_mode === "true")
      return cancelReminder(car, kind);
    if (!live || car.reminders?.[kind] !== undefined) return;
    const reminders = (car.reminders ??= {});
    reminders[kind] = setTimeout(() => {
      reminders[kind] = "sent";
      this.alert(car, kind);
    }, 120000);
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
    const previousState = d.state;
    const now = Date.now();
    const tireWarning =
      this.options.attention &&
      key !== "active_route" &&
      key.startsWith("tpms_soft_warning_") &&
      value === "true" &&
      d[key] === "false";
    if (key === "active_route") {
      car.route = readRoute(value);
      car.arrivalAt = car.route && now + car.route.minutes * 60000;
    } else {
      if (key === "model") clearChangedAppearance(car, value);
      delete car.previous?.[key];
      if (value === "" || value === "nil") delete d[key];
      else d[key] = value;
    }

    if (key === "time_to_full_charge") {
      const hours = numeric(d.time_to_full_charge);
      car.completionAt = hours && hours > 0 ? now + Math.ceil(hours * 60) * 60000 : undefined;
    }
    // A replay may invalidate a pending alert but must never start one.
    const presence = key === "is_user_present" || key === "state";
    this.reminder(car, "unlocked", unattended(d), !retained && (presence || key === "locked"));
    if (this.options.attention) {
      this.reminder(
        car,
        "open",
        unattendedOpen(d),
        !retained &&
          (presence ||
            (key !== "charge_port_door_open" && key.endsWith("_open")) ||
            key === "sun_roof_state"),
      );
      if (!retained && tireWarning && d.healthy !== "false" && d.service_mode !== "true")
        this.alert(car, "tire");
    }
    observe(car, previousState, now, retained);
    if (retained) return;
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
