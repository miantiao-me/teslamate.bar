import { numeric, percentage, clock, join, type Translate } from "./format.ts";
import type { Car, Values } from "./fleet.ts";

type Baseline = { at: number; level?: number; km: number };
export type Session = ({ kind: "drive" } & Baseline) | { kind: "park"; at: number; level: number };
export type Trip = { ended: number; minutes: number; km: number; change?: number };

function tripSince(start: Baseline, data: Values, now: number): Trip | undefined {
  const km = numeric(data.odometer);
  if (km === undefined || now < start.at) return;
  const distance = Math.round((km - start.km) * 10) / 10;
  if (distance <= 0) return;
  const level = percentage(data.battery_level);
  return {
    ended: now,
    minutes: Math.max(1, Math.round((now - start.at) / 60000)),
    km: distance,
    change: start.level !== undefined && level !== undefined ? level - start.level : undefined,
  };
}

// Only an observed departure starts a drive. Replays can interrupt, never start, a session.
export function observe(
  car: Car,
  previousState: string | undefined,
  now: number,
  retained: boolean,
) {
  const { data, session } = car;
  const { state } = data;
  if (previousState === "driving" && state !== "driving") car.route = undefined;
  if (data.healthy === "false" || data.service_mode === "true") {
    car.session = undefined;
    return;
  }
  if (retained) {
    if (state !== previousState || data.charging_state === "Charging") car.session = undefined;
    return;
  }
  if (state === "driving") {
    if (previousState === state) return;
    const km = numeric(data.odometer);
    const departing =
      previousState === "online" || previousState === "asleep" || previousState === "charging";
    car.session =
      departing && km !== undefined
        ? { kind: "drive", at: now, km, level: percentage(data.battery_level) }
        : undefined;
    return;
  }
  const parked = state === "online" || state === "asleep";
  if (session?.kind === "drive" && (parked || state === "charging"))
    car.lastTrip = tripSince(session, data, now) ?? car.lastTrip;
  if (!parked || data.charging_state === "Charging") {
    car.session = undefined;
  } else if (session?.kind !== "park") {
    const level = percentage(data.battery_level);
    car.session = level === undefined ? undefined : { kind: "park", at: now, level };
  }
}

export function travel(car: Car, now: number, t: Translate) {
  const { session, lastTrip: last, data } = car;
  const driving = session?.kind === "drive" && tripSince(session, data, now);
  const delta = (value?: number) =>
    value === undefined ? "" : (value > 0 ? "+" : value < 0 ? "−" : "") + Math.abs(value) + "%";
  const duration = (minutes: number) =>
    minutes < 60
      ? minutes + t(" min", " 分钟")
      : Math.floor(minutes / 60) +
        t(" h", " 小时") +
        (minutes % 60 ? " " + (minutes % 60) + t(" min", " 分钟") : "");
  const tripText = (trip: Trip) =>
    join(trip.km + " km", duration(trip.minutes), delta(trip.change));
  const level = percentage(data.battery_level);
  let parked;
  if (session?.kind === "park" && level !== undefined) {
    const minutes = Math.max(0, Math.floor((now - session.at) / 60000));
    const change = level - session.level;
    if (minutes || change)
      parked = { duration: duration(minutes), change: delta(change), changed: change !== 0 };
  }
  return {
    driving: driving ? tripText(driving) : "",
    parked,
    last: last && { time: clock(last.ended), text: tripText(last) },
  };
}
