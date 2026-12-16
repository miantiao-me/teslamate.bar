import { expect, test, vi } from "vite-plus/test";
import { Fleet } from "../src/fleet.ts";
import { restore } from "../src/snapshot.ts";
import { dashboard } from "./dashboard.ts";

test("navigation shows arrival energy including zero and converts route miles without storing coordinates", () => {
  const { fleet, send, render, panel } = dashboard();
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

test("a new drive cannot revive a previous destination, including in widgets", () => {
  const { send, render } = dashboard();
  send({ active_route: '{"destination":"Old address","minutes_to_arrival":18}', state: "driving" });
  expect(render().tray.tooltip).toContain("Old address");
  send({ state: "online" });
  send({ state: "driving" });
  expect(JSON.stringify(render())).not.toContain("Old address");
  expect(render().notch).not.toHaveProperty("activity");
});

test("a retained route cancellation immediately retires the notch activity", () => {
  const { send, render } = dashboard();
  send({ state: "driving", active_route: '{"destination":"Bay","minutes_to_arrival":8}' });
  expect(render().notch).toHaveProperty("activity");
  send({ active_route: "nil" }, true);
  expect(render().notch).not.toHaveProperty("activity");
  expect(render().tray.tooltip).not.toContain("Bay");
});

test("parking spans sleep but starts over after charging and connection loss", () => {
  const { fleet, send, panel, render } = dashboard();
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

test("when readings become stale the last parking duration stays visible and stops advancing", () => {
  const { send, panel, fleet } = dashboard();
  send({ state: "asleep", battery_level: 60 });
  fleet.tab = "trip";
  vi.advanceTimersByTime(4 * 60000);
  expect(panel()).toContain("4 min");
  vi.advanceTimersByTime(6 * 60000);
  expect(panel()).toContain("Last known");
  expect(panel()).toContain("5 min");
  send({ battery_level: 59 });
  expect(panel()).toContain("10 min · −1%");
});

test("only witnessed drives are summarized and a restart keeps a single trip without locations", async () => {
  let saved = "";
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, v: string) => {
      saved = v;
    },
  });
  const { fleet, send, panel } = dashboard();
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
  const restarted = new Fleet("", false, vi.fn<(...args: unknown[]) => void>());
  await restore(restarted, "broker", "driver");
  expect(restarted.car?.lastTrip).toEqual(fleet.car?.lastTrip);
  send({ state: "driving" });
  fleet.reset("disconnected");
  fleet.reset("connected");
  send({ state: "driving", odometer: 1600 }, true);
  send({ odometer: 1610, state: "online" });
  expect(fleet.car?.lastTrip?.km).toBe(16.7);
});

test("a completed trip survives clearing the last saved telemetry field", async () => {
  let saved = "";
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, v: string) => {
      saved = v;
    },
  });
  const { fleet, send } = dashboard();
  const save = await restore(fleet, "broker", "driver");
  send({ state: "online", odometer: 1 });
  send({ state: "driving" });
  vi.advanceTimersByTime(60000);
  send({ odometer: 2, state: "online" });
  send({ odometer: "nil" });
  save();
  const restarted = new Fleet("", false, vi.fn<(...args: unknown[]) => void>());
  await restore(restarted, "broker", "driver");
  expect(restarted.car?.lastTrip).toMatchObject({ km: 1, minutes: 1 });
});
