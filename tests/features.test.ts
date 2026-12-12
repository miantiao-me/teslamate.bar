import { afterEach, expect, test, vi } from "vite-plus/test";
import { Fleet } from "../src/fleet.ts";
import { restore } from "../src/snapshot.ts";
import { view } from "../src/views.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(optIn = true) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 8, 20, 0));
  const alert = vi.fn();
  const fleet = new Fleet("", optIn, alert, { geofence: optIn, attention: optIn });
  fleet.reset("connected");
  const send = (values: Record<string, string | number | boolean>, retained = false, id = "1") => {
    for (const [key, value] of Object.entries(values))
      fleet.receive(fleet.prefix + id + "/" + key, String(value), retained);
  };
  const render = (zh = false) => view(fleet, zh, true);
  const panel = (zh = false) => JSON.stringify(render(zh).panel);
  return { fleet, send, alert, panel, render };
}

test("charging ETA stays anchored across refreshes and a future schedule supersedes stopped", () => {
  const { send, render, panel } = setup();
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

test("navigation shows arrival energy including zero and converts route miles without storing coordinates", () => {
  const { fleet, send, render, panel } = setup();
  send({
    state: "driving",
    active_route: JSON.stringify({
      destination: "Station",
      energy_at_arrival: 0,
      miles_to_arrival: 10.4,
      minutes_to_arrival: 23,
      traffic_minutes_delay: 2.5,
      location: { latitude: 1 },
    }),
  });
  expect(panel()).toContain("16.7 km");
  expect(panel()).toContain("20:23");
  expect(panel()).toContain("3 min");
  expect(JSON.stringify(render().notch)).toContain("0%");
  expect(JSON.stringify(render().widget.large)).toContain("16.7 km");
  expect(JSON.stringify(fleet.car)).not.toContain("latitude");
  send({ active_route: '{"destination":"Old","minutes_to_arrival":4,"error":"lost"}' });
  expect(fleet.car?.route).toBeUndefined();
  expect(panel()).not.toContain("Station");
});

test("parking spans sleep but starts over after charging and connection loss", () => {
  const { fleet, send, panel, render } = setup();
  send({ state: "online", battery_level: 77, locked: true });
  vi.advanceTimersByTime(3600000);
  send({ state: "asleep", battery_level: 75 });
  fleet.tab = "trip";
  expect(panel()).toContain("1 h · −2%");
  expect(JSON.stringify(render().widget.large)).toContain("−2%");
  send({ charging_state: "Charging" });
  expect(panel()).not.toContain("−2%");
  send({ battery_level: 80, charging_state: "Complete", state: "online" });
  fleet.reset("disconnected");
  fleet.reset("connected");
  send({ state: "online", battery_level: 72 });
  expect(panel()).not.toContain("−8%");
});

test("only witnessed drives are summarized and a restart keeps a single trip without locations", async () => {
  let saved = "";
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, v: string) => {
      saved = v;
    },
  });
  const { fleet, send, panel } = setup();
  const save = await restore(fleet, "broker", "driver");
  send({ state: "online", geofence: "Private", odometer: 1500, battery_level: 82 });
  expect(panel()).toContain("Private");
  send({ state: "driving", active_route: '{"destination":"Office","minutes_to_arrival":20}' });
  vi.advanceTimersByTime(1200000);
  send({ odometer: 1516.7, battery_level: 77, state: "online" });
  fleet.tab = "trip";
  expect(panel()).toContain("16.7 km · 20 min · −5%");
  save();
  expect(saved).not.toMatch(/Private|geofence|Office|active_route/);
  const restarted = new Fleet("", false, vi.fn());
  await restore(restarted, "broker", "driver");
  expect(restarted.car?.lastTrip).toEqual(fleet.car?.lastTrip);
  send({ state: "driving" });
  fleet.reset("disconnected");
  fleet.reset("connected");
  send({ state: "driving", odometer: 1600 }, true);
  send({ odometer: 1610, state: "online" });
  expect(fleet.car?.lastTrip?.km).toBe(16.7);
});

test("new privacy and notification options default to off", () => {
  const { fleet, send, panel, alert } = setup(false);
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
  const { send, panel, alert } = setup();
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

test("tire pressure alerts only fire on confirmed live transitions outside service mode", () => {
  const { send, alert } = setup();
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
  const { send, panel } = setup();
  expect(panel()).not.toContain("read access");
  vi.advanceTimersByTime(60000);
  expect(panel()).toContain("read access");
  send({ model: "S" });
  expect(panel()).toContain("restarting TeslaMate");
  send({ battery_level: 0 });
  expect(panel()).not.toContain("restarting TeslaMate");
});

test("a live closure or a disconnect cancels an outstanding window alert", () => {
  const { send, fleet, render, alert } = setup();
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

test("the vehicle switcher shows each car's own battery and status", () => {
  const { send, render } = setup();
  send({ display_name: "First", state: "asleep", battery_level: 36 });
  send({ display_name: "Second", state: "online", battery_level: 72 }, false, "2");
  const buttons = render().panel.children[0].children[0].props.popoverMenuButton;
  expect(buttons).toMatchObject([
    { label: "First · 36% · Asleep", checked: true },
    { label: "Second · 72% · Online", checked: false },
  ]);
});
