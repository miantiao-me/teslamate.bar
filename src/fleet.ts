import { observe, type Session, type Trip } from "./journey.ts";
import { readRoute, chargeEstimate } from "./estimates.ts";
import { openingFields, groupReading } from "./openings.ts";
import { clearReminders, updateAlerts, type Alert, type Reminders } from "./alerts.ts";
import { vehicleModel } from "./appearance.ts";
import { readings, snapshot, savedFields } from "./snapshot.ts";
import type { Connection } from "./mqtt.ts";

const fields = [
  ...savedFields,
  ...openingFields,
  "charge_port_door_open",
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
export interface Car {
  id: string;
  data: Values;
  previous?: Values;
  lastSeen?: number;
  route?: ReturnType<typeof readRoute>;
  chargeEta?: ReturnType<typeof chargeEstimate>;
  session?: Session;
  lastTrip?: Trip;
  activity?: { id: string; expiresAt: number; kind: NonNullable<ReturnType<typeof focus>> };
  reminders?: Reminders;
}

export function carName(car: Car, data = readings(car)) {
  return data.display_name || vehicleModel(data.model) || data.model || "Tesla #" + car.id;
}

function inProgress(value?: string) {
  return Number(value) > 0 && Number(value) < 100;
}

export function liveUntil(car: Car) {
  return car.lastSeen === undefined ? 0 : car.lastSeen + 5 * 60000;
}

export function focus(car: Car) {
  const d = car.data;
  if (d.state === "asleep" || d.state === "offline" || d.healthy === "false") return;
  if (
    d.plugged_in !== "false" &&
    (d.charging_state === "NoPower" || d.charging_state === "Charging")
  )
    return d.charging_state;
  if (d.state === "updating" || (d.update_available === "true" && inProgress(d.install_perc)))
    return "install";
  if (d.update_available === "true" && inProgress(d.download_perc)) return "download";
  if (d.state === "driving" && car.route) return "navigation";
  if (d.is_preconditioning === "true") return "climate";
  if (d.charging_state === "Complete" && d.plugged_in !== "false") return "Complete";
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
  private filters = new Set<string>([...fields, "time_to_full_charge"]);
  private accepts(key: string): key is Field | "active_route" | "time_to_full_charge" {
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
      clearReminders(car);
      car.session = undefined;
      car.chargeEta = undefined;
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
    let car = this.cars.get(id);
    if (!car) {
      car = { id, data: {} };
      this.cars.set(id, car);
    }
    const { data } = car;
    const previousState = data.state;
    const now = Date.now();
    if (key === "active_route") {
      car.route = readRoute(value, now);
    } else if (key === "time_to_full_charge") {
      car.chargeEta = chargeEstimate(value, now);
    } else {
      const prior = data[key];
      if (key === "model") clearChangedAppearance(car, value);
      delete car.previous?.[key];
      if (value === "" || value === "nil") delete data[key];
      else data[key] = value;
      if (car.previous) {
        for (const group of ["doors_open", "windows_open"] as const)
          if (car.previous[group] && groupReading(data, group)) delete car.previous[group];
      }
      if (
        (key === "charging_state" && prior === "Charging" && value !== "Charging") ||
        (key === "plugged_in" && value === "false")
      )
        car.chargeEta = undefined;
      updateAlerts(car, key, prior, retained, !!this.options.attention, this.alert);
    }
    observe(car, previousState, now, retained);
    const kind = focus(car);
    if (car.activity?.kind !== kind) car.activity = undefined;
    if (retained) return;
    car.lastSeen = now;
    if (!kind || car.activity) return;
    const terminal = kind === "Complete" || kind === "NoPower";
    if (terminal && key !== "charging_state") return;
    const duration = kind === "Complete" ? 30000 : kind === "NoPower" ? 60000 : 8 * 3600000 - 1000;
    car.activity = { id: id + "-" + kind + "-" + now, kind, expiresAt: now + duration };
  }
}
