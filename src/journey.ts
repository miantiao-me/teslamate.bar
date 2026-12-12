import { numeric, clock, join, type Translate } from "./format.ts";
import type { Car, Values } from "./fleet.ts";

type Point = { at: number; level?: number; km?: number };
export type Session = Point & { kind: "drive" | "park" };
export type Trip = { ended: number; minutes: number; km: number; change?: number };

function point(data: Values, at: number): Point {
  const level = numeric(data.battery_level);
  return {
    at,
    level: level !== undefined && level >= 0 && level <= 100 ? level : undefined,
    km: numeric(data.odometer),
  };
}

function changeSince(start: Point, end: Point) {
  return start.level !== undefined && end.level !== undefined ? end.level - start.level : undefined;
}

function tripSince(start: Session, end: Point): Trip | undefined {
  if (start.km === undefined || end.km === undefined || end.km <= start.km || end.at < start.at)
    return;
  return {
    ended: end.at,
    minutes: Math.max(1, Math.round((end.at - start.at) / 60000)),
    km: Math.round((end.km - start.km) * 10) / 10,
    change: changeSince(start, end),
  };
}

function progress(car: Car, live: boolean) {
  const start = car.session;
  if (!start) return;
  const end = point(car.data, live ? Date.now() : (car.lastSeen ?? start.at));
  if (start.kind === "drive") return { driving: tripSince(start, end) };
  return {
    parked: { minutes: Math.floor((end.at - start.at) / 60000), change: changeSince(start, end) },
  };
}

// Only a witnessed departure can start a trip. Never splice together two connections.
export function observe(
  car: Car,
  previousState: string | undefined,
  now: number,
  retained: boolean,
) {
  const { data, session } = car;
  const { state } = data;
  if (data.healthy === "false" || data.service_mode === "true") {
    car.session = undefined;
    return;
  }
  if (retained) {
    if (state !== previousState || data.charging_state === "Charging") car.session = undefined;
    return;
  }
  if (state === "driving") {
    if (previousState !== state) {
      car.session =
        previousState === "online" || previousState === "asleep" || previousState === "charging"
          ? { kind: "drive", ...point(data, now) }
          : undefined;
    }
    return;
  }
  const parked = state === "online" || state === "asleep";
  if (session?.kind === "drive" && (parked || state === "charging")) {
    const trip = tripSince(session, point(data, now));
    if (trip && trip.km > 0) car.lastTrip = trip;
  }
  if (!parked || data.charging_state === "Charging") {
    car.session = undefined;
    return;
  }
  if (session?.kind !== "park" || session.level === undefined) {
    car.session = { kind: "park", ...point(data, now) };
  }
}

export function readRoute(value: string) {
  if (!value || value === "nil") return;
  try {
    const route = JSON.parse(value);
    if (
      typeof route?.destination === "string" &&
      route.destination &&
      Number.isFinite(route.minutes_to_arrival) &&
      !route.error &&
      route.minutes_to_arrival >= 0
    )
      return {
        destination: route.destination as string,
        minutes: Math.ceil(route.minutes_to_arrival),
        km:
          Number.isFinite(route.miles_to_arrival) && route.miles_to_arrival >= 0
            ? Math.round(route.miles_to_arrival * 1.609344 * 10) / 10
            : undefined,
        energy:
          Number.isFinite(route.energy_at_arrival) &&
          route.energy_at_arrival >= 0 &&
          route.energy_at_arrival <= 100
            ? Math.round(route.energy_at_arrival)
            : undefined,
        delay:
          Number.isFinite(route.traffic_minutes_delay) && route.traffic_minutes_delay > 0
            ? Math.ceil(route.traffic_minutes_delay)
            : undefined,
      };
  } catch {
    /* A malformed route clears the previous destination. */
  }
}

export function travel(car: Car, live: boolean, t: Translate) {
  const current = progress(car, live);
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
  const park = current?.parked;
  const parked =
    park && park.change !== undefined && (park.minutes >= 1 || park.change !== 0)
      ? { duration: duration(park.minutes), change: delta(park.change) }
      : undefined;
  const last = car.lastTrip;
  return {
    driving: current?.driving ? tripText(current.driving) : "",
    parked,
    last: last && { time: clock(last.ended), text: tripText(last) },
  };
}
