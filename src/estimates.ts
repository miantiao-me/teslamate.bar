import { numeric } from "./format.ts";

function estimate(minutes: number, now: number) {
  const rounded = Math.ceil(minutes);
  return { minutes: rounded, at: now + rounded * 60000 };
}

export function chargeEstimate(value: string, now: number) {
  const hours = numeric(value);
  return hours !== undefined && hours > 0 ? estimate(hours * 60, now) : undefined;
}

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function readRoute(value: string, now: number) {
  if (!value || value === "nil") return;
  try {
    const route: Record<string, unknown> | null = JSON.parse(value);
    if (
      typeof route?.destination === "string" &&
      route.destination &&
      nonnegative(route.minutes_to_arrival) &&
      !route.error
    )
      return {
        destination: route.destination,
        ...estimate(route.minutes_to_arrival, now),
        km: nonnegative(route.miles_to_arrival)
          ? Math.round(route.miles_to_arrival * 1.609344 * 10) / 10
          : undefined,
        energy:
          nonnegative(route.energy_at_arrival) && route.energy_at_arrival <= 100
            ? Math.round(route.energy_at_arrival)
            : undefined,
        delay:
          nonnegative(route.traffic_minutes_delay) && route.traffic_minutes_delay > 0
            ? Math.ceil(route.traffic_minutes_delay)
            : undefined,
      };
  } catch {
    /* A malformed route clears the previous destination. */
  }
}
