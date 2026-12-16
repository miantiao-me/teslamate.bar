import { expect, test, vi } from "vite-plus/test";
import { dashboard } from "./dashboard.ts";

test("charging ETA stays anchored across refreshes and a future schedule supersedes stopped", () => {
  const { send, render, panel } = dashboard();
  send({
    state: "charging",
    plugged_in: true,
    charging_state: "Charging",
    time_to_full_charge: 0.58,
    charger_phases: 3,
    charger_actual_current: 12,
    charge_current_request: 16,
    charge_current_request_max: 32,
  });
  expect(panel()).toContain("20:35");
  expect(panel()).toContain("3-phase");
  expect(panel()).toContain("16 A / 32 A");
  vi.advanceTimersByTime(60000);
  expect(JSON.stringify(render().widget.large)).toContain("20:35");
  send({
    state: "online",
    charging_state: "Stopped",
    scheduled_charging_start_time: new Date(2026, 10, 8, 22, 0).toISOString(),
  });
  expect(render().tray.tooltip).toContain("Scheduled for 22:00");
  expect(panel()).not.toContain("20:35");
  send({ plugged_in: false, charge_port_door_open: true });
  expect(panel()).toContain("Charge port open");
  expect(render().tray.tooltip).not.toContain("Scheduled");
});

test("a new charging session waits for its own ETA, even when the time arrives first", () => {
  const { send, render } = dashboard();
  send({ time_to_full_charge: 0.5, plugged_in: true, charging_state: "Charging" });
  expect(render().tray.tooltip).toContain("20:30");
  send({ charging_state: "Complete", plugged_in: false });
  send({ plugged_in: true, charging_state: "Charging" });
  expect(render().tray.tooltip).not.toMatch(/20:30|30 min left/);
  send({ time_to_full_charge: 1 });
  expect(render().tray.tooltip).toContain("21:00");
});

test("expired ETAs are not renewed by unrelated messages", () => {
  const { send, render } = dashboard();
  send({ charging_state: "Charging", time_to_full_charge: 0.05 });
  vi.advanceTimersByTime(4 * 60000);
  send({ healthy: true });
  expect(render().tray.tooltip).not.toContain("3 min left");
  expect(render().tray.tooltip).toContain("Charging");
});

test("ending a session clears its estimated time even if the plug is removed first", () => {
  const { send, render } = dashboard();
  send({ plugged_in: true, charging_state: "Charging", time_to_full_charge: 1 });
  send({ plugged_in: false });
  send({ plugged_in: true });
  expect(render().tray.tooltip).not.toContain("60 min left");
});

test("charging power loss wins over a simultaneous software progress reading", () => {
  const { send, render } = dashboard();
  send({ charging_state: "NoPower", update_available: true, download_perc: 42 });
  const result = render();
  expect(result.tray.tooltip).toContain("Charging power lost");
  expect(JSON.stringify(result.notch?.expanded)).not.toContain("Progress");
  send({ charging_state: "Disconnected" });
  expect(render().tray.tooltip).toContain("Downloading 42%");
  expect(JSON.stringify(render().notch?.expanded)).toContain("Progress");
});

test("counts down to the anchored ETA and hides it when a lower limit arrives first", () => {
  const { send, panel, render } = dashboard();
  send({
    charging_state: "Charging",
    battery_level: 75,
    charge_limit_soc: 80,
    time_to_full_charge: 0.5,
  });
  expect(panel()).toContain("30 min left");
  vi.advanceTimersByTime(60000);
  expect(panel()).toContain("29 min left");
  send({ charge_limit_soc: 70 });
  expect(panel()).toContain("Limit 70%");
  expect(JSON.stringify(render().widget)).not.toMatch(/min left|20:30/);
  expect(panel()).not.toMatch(/min left|20:30/);
});
