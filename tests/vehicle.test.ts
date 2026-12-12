import { expect, test, vi } from "vite-plus/test";
import { dashboard, nodes } from "./dashboard.ts";

test("new privacy and notification options default to off", () => {
  const { fleet, send, panel, alert } = dashboard(false);
  expect(fleet.topics.join(" ")).not.toMatch(
    /geofence|location|latitude|longitude|active_route|vin/,
  );
  send({
    state: "online",
    geofence: "Private",
    is_user_present: false,
    driver_rear_door_open: true,
    tpms_soft_warning_fr: false,
  });
  send({ tpms_soft_warning_fr: true });
  vi.advanceTimersByTime(120000);
  expect(alert).not.toHaveBeenCalled();
  expect(panel()).not.toContain("Private");
});

test("door details are side-specific and an open reminder requires continuous absence", () => {
  const { send, panel, alert } = dashboard();
  send({ state: "online", is_user_present: false, driver_rear_door_open: true }, true);
  send({ healthy: true });
  vi.advanceTimersByTime(120000);
  expect(alert).not.toHaveBeenCalled();
  send({ passenger_front_window_open: true });
  expect(panel(true)).toContain("副驾侧前窗");
  expect(panel(true)).toContain("驾驶侧后门");
  vi.advanceTimersByTime(119000);
  send({ is_user_present: true });
  vi.advanceTimersByTime(2000);
  expect(alert).not.toHaveBeenCalled();
  send({ is_user_present: false });
  vi.advanceTimersByTime(120000);
  send({ state: "online" });
  vi.advanceTimersByTime(120000);
  expect(alert.mock.calls.map((c) => c[1])).toEqual(["open"]);
});

test("a live closure or a disconnect cancels an outstanding window alert", () => {
  const { send, fleet, render, alert } = dashboard();
  send({ state: "online", is_user_present: false, driver_front_window_open: true });
  expect(render().tray.icon).toBe("ri:alert-line");
  send({ driver_front_window_open: false }, true);
  vi.advanceTimersByTime(120000);
  expect(alert).not.toHaveBeenCalled();
  send({ trunk_open: true });
  fleet.reset("disconnected");
  vi.advanceTimersByTime(120000);
  expect(alert).not.toHaveBeenCalled();
});

test("all four live windows supersede a cached group warning, incomplete readings do not assert closure", () => {
  const { fleet, send, panel } = dashboard();
  send({ windows_open: true });
  fleet.reset("connected");
  send({ driver_front_window_open: false });
  expect(panel()).not.toContain("Windows closed");
  send({
    driver_rear_window_open: false,
    passenger_front_window_open: false,
    passenger_rear_window_open: false,
  });
  expect(panel()).toContain("Windows closed");
  expect(panel()).not.toContain("Windows open");
  expect(panel()).not.toContain("Includes saved readings");
});

test("replaying completed window readings retains their correction on the next reconnect", () => {
  const { send, fleet, panel } = dashboard();
  send({ windows_open: true });
  fleet.reset("connected");
  send(
    {
      driver_front_window_open: false,
      driver_rear_window_open: false,
      passenger_front_window_open: false,
      passenger_rear_window_open: false,
    },
    true,
  );
  fleet.reset("connected");
  expect(panel()).toContain("Windows closed");
  expect(panel()).not.toContain("Windows open");
});

test("tire pressure alerts only fire on confirmed live transitions outside service mode", () => {
  const { send, alert } = dashboard();
  send({ tpms_soft_warning_fl: true }, true);
  send({ tpms_soft_warning_fl: true });
  send({ tpms_soft_warning_fl: false, service_mode: true });
  send({ tpms_soft_warning_fl: true });
  send({ tpms_soft_warning_fl: false, service_mode: false });
  send({ tpms_soft_warning_fl: true });
  send({ tpms_soft_warning_fl: true });
  expect(alert.mock.calls.map((c) => c[1])).toEqual(["tire"]);
});

test("setup guidance waits a minute and disappears once useful readings arrive", () => {
  const { send, panel } = dashboard();
  expect(panel()).not.toContain("read access");
  vi.advanceTimersByTime(60000);
  expect(panel()).toContain("read access");
  send({ model: "S" });
  expect(panel()).toContain("restarting TeslaMate");
  send({ battery_level: 0 });
  expect(panel()).not.toContain("restarting TeslaMate");
});

test("the vehicle switcher shows each car's own battery and status", () => {
  const { send, render } = dashboard();
  send({ display_name: "First", state: "asleep", battery_level: 36 });
  send({ display_name: "Second", state: "online", battery_level: 72 }, false, "2");
  const buttons = nodes(render().panel).find((n) => n.props.popoverMenuButton)!.props
    .popoverMenuButton;
  expect(buttons).toMatchObject([
    { label: "First · 36% · Asleep", checked: true },
    { label: "Second · 72% · Online", checked: false },
  ]);
});
