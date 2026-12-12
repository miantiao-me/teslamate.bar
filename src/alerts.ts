import type { Car, Values } from "./fleet.ts";
import { isOpeningField, unattendedOpen } from "./openings.ts";

type Reminder = "unlocked" | "open";
export type Alert = "Complete" | "NoPower" | Reminder | "tire";
export type Reminders = Partial<Record<Reminder, ReturnType<typeof setTimeout> | "sent">>;

export function unattended(data: Values) {
  return (
    data.locked === "false" &&
    data.is_user_present === "false" &&
    data.state === "online" &&
    data.service_mode !== "true"
  );
}

function cancel(car: Car, kind: Reminder) {
  const timer = car.reminders?.[kind];
  if (timer === undefined) return;
  if (timer !== "sent") clearTimeout(timer);
  delete car.reminders?.[kind];
}

export function clearReminders(car: Car) {
  cancel(car, "unlocked");
  cancel(car, "open");
}

export function updateAlerts(
  car: Car,
  key: keyof Values,
  prior: string | undefined,
  retained: boolean,
  attention: boolean,
  alert: (car: Car, kind: Alert) => void,
) {
  const { data } = car;
  if (data.healthy === "false") return clearReminders(car);

  // Replays can cancel timers. Only a live change in a relevant topic may arm one.
  function reminder(kind: Reminder, active: boolean, relevant: boolean) {
    if (!active) return cancel(car, kind);
    if (retained || !relevant || car.reminders?.[kind] !== undefined) return;
    const reminders = (car.reminders ??= {});
    reminders[kind] = setTimeout(() => {
      reminders[kind] = "sent";
      alert(car, kind);
    }, 120000);
  }

  const presence = key === "is_user_present" || key === "state";
  reminder("unlocked", unattended(data), presence || key === "locked");
  if (attention) reminder("open", unattendedOpen(data), presence || isOpeningField(key));
  if (retained) return;

  const state = data.charging_state;
  if (
    key === "charging_state" &&
    prior === "Charging" &&
    (state === "Complete" || state === "NoPower")
  )
    alert(car, state);
  if (
    attention &&
    data.service_mode !== "true" &&
    key.startsWith("tpms_soft_warning_") &&
    prior === "false" &&
    data[key] === "true"
  )
    alert(car, "tire");
}
