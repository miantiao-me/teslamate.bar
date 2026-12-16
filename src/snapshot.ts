import type { Car, Fleet, Values } from "./fleet.ts";
import type { Trip } from "./journey.ts";
import { groupReading } from "./openings.ts";

// Never restore a charging session, alert, route or presence signal from disk.
export const savedFields = [
  "display_name",
  "model",
  "wheel_type",
  "exterior_color",
  "version",
  "odometer",
  "battery_level",
  "est_battery_range_km",
  "rated_battery_range_km",
  "charge_limit_soc",
  "locked",
  "windows_open",
  "doors_open",
  "frunk_open",
  "trunk_open",
  "sentry_mode",
  "inside_temp",
  "outside_temp",
  "tpms_pressure_fl",
  "tpms_pressure_fr",
  "tpms_pressure_rl",
  "tpms_pressure_rr",
] as const;

export function readings(car: Car): Values {
  return car.previous ? { ...car.previous, ...car.data } : car.data;
}

export function snapshot(values: Values): Values {
  const result: Values = {};
  for (const key of savedFields) {
    const value =
      values[key] ??
      (key === "doors_open" || key === "windows_open" ? groupReading(values, key) : undefined);
    if (typeof value === "string" && value.length > 0) result[key] = value;
  }
  return result;
}

function savedTrip(value?: Trip): Trip | undefined {
  if (
    !value ||
    !Number.isFinite(value.ended) ||
    !Number.isFinite(value.minutes) ||
    !Number.isFinite(value.km) ||
    value.km <= 0 ||
    value.minutes < 1
  )
    return;
  const { ended, minutes, km, change } = value;
  return { ended, minutes, km, change: Number.isFinite(change) ? change : undefined };
}

const storageKey = "snapshot-v1";

export async function restore(fleet: Fleet, broker: string, username: string) {
  const identity = new TextEncoder().encode(JSON.stringify([broker, username, fleet.prefix]));
  const hash = await crypto.subtle.digest("SHA-256", identity);
  const source = Array.from(new Uint8Array(hash)).join(".");
  let last = "";
  try {
    last = localStorage.getItem(storageKey) ?? "";
    const saved = last && JSON.parse(last);
    if (saved?.source === source && Array.isArray(saved.cars)) {
      for (const entry of saved.cars) {
        if (!/^\d+$/.test(entry?.id) || !entry.values) continue;
        const previous = snapshot(entry.values);
        const lastTrip = savedTrip(entry.lastTrip);
        if (lastTrip || Object.keys(previous).length)
          fleet.cars.set(entry.id, {
            id: entry.id,
            data: {},
            previous,
            lastTrip,
          });
      }
    }
  } catch {
    /* An unreadable snapshot must not prevent MQTT startup. */
  }

  return () => {
    const cars = Array.from(fleet.cars.values(), (car) => ({
      id: car.id,
      values: snapshot(readings(car)),
      lastTrip: car.lastTrip,
    })).filter((car) => car.lastTrip || Object.keys(car.values).length);
    const next = JSON.stringify({ source, cars });
    if (last === next) return;
    try {
      localStorage.setItem(storageKey, next);
      last = next;
    } catch {
      /* Live readings are still usable when local storage is full. */
    }
  };
}
