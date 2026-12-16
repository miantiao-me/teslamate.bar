import { test, expect, vi, afterEach } from "vite-plus/test";
import { Fleet } from "../src/fleet.ts";
import { readings, restore } from "../src/snapshot.ts";
import { view } from "../src/views.ts";

const host = "tls://test.example:8883";
function storage(initial = "") {
  let data = initial;
  const setItem = vi.fn<(key: string, value: string) => void>((_key, value) => {
    data = value;
  });
  vi.stubGlobal("localStorage", { getItem: () => data, setItem });
  return { saved: () => data, setItem };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a restart keeps per-car readings without reviving a session, location or alerts", async () => {
  const db = storage();
  const alert = vi.fn<(...args: unknown[]) => void>();
  const fleet = new Fleet("garage", true, alert);
  const save = await restore(fleet, host, "account");
  for (const [key, value] of Object.entries({
    locked: "false",
    is_user_present: "false",
    battery_level: "0",
    display_name: "Ruby",
    charging_state: "Charging",
    state: "charging",
    time_to_full_charge: "1",
    active_route: '{"destination":"Private","minutes_to_arrival":30}',
  })) {
    fleet.receive(fleet.prefix + "1/" + key, value, true);
  }
  fleet.receive(fleet.prefix + "2/battery_level", "52", true);
  save();
  save();
  expect(db.setItem).toHaveBeenCalledTimes(1);
  expect(db.saved()).not.toMatch(
    /Private|test.example|account|charging_state|is_user_present|active_route|time_to_full_charge/,
  );
  const next = new Fleet("garage", true, alert);
  const flush = await restore(next, host, "account");
  next.reset("connected");
  expect(view(next, false, true).tray.title).toBe("0%");
  expect(view(next, false, true).tray.tooltip).toContain("Last known");
  next.receive(next.prefix + "1/healthy", "true", false);
  expect(view(next, false, true).tray.tooltip).toContain("Includes saved readings");
  next.receive(next.prefix + "1/charging_state", "Complete", false);
  expect(alert).not.toHaveBeenCalled();
  next.receive(next.prefix + "1/battery_level", "", false);
  flush();
  expect(readings(next.car!).battery_level).toBeUndefined();
  next.selected = "2";
  expect(view(next, false, true).tray.title).toBe("52%");
  const reload = new Fleet("garage", false, alert);
  await restore(reload, host, "account");
  expect(readings(reload.car!).battery_level).toBeUndefined();
});

test("no snapshot crosses broker, user or namespace boundaries", async () => {
  storage("corrupt");
  const fleet = new Fleet("", false, vi.fn<(...args: unknown[]) => void>());
  const save = await restore(fleet, host, "first");
  fleet.receive(fleet.prefix + "1/display_name", "Ruby", true);
  save();
  for (const [broker, user, namespace] of [
    [host, "second", ""],
    ["tcp://other:1883", "first", ""],
    [host, "first", "other"],
  ]) {
    const next = new Fleet(namespace, false, vi.fn<(...args: unknown[]) => void>());
    await restore(next, broker, user);
    expect(next.car).toBeUndefined();
  }
});

test("a partial replay after reconnect preserves readings, without a stale navigation or lock alert", () => {
  vi.useFakeTimers();
  const notify = vi.fn<(...args: unknown[]) => void>();
  const fleet = new Fleet("", true, notify);
  fleet.reset("connected");
  for (const [key, value] of Object.entries({
    locked: "false",
    battery_level: "61",
    state: "driving",
    active_route: '{"destination":"Private","minutes_to_arrival":14}',
  }))
    fleet.receive(fleet.prefix + "1/" + key, value, false);
  fleet.reset("disconnected");
  fleet.reset("connecting");
  fleet.reset("connected");
  fleet.receive(fleet.prefix + "1/state", "online", false);
  fleet.receive(fleet.prefix + "1/is_user_present", "false", false);
  vi.advanceTimersByTime(120000);
  expect(view(fleet, false, true).tray.title).toBe("61%");
  expect(JSON.stringify(view(fleet, false, true))).not.toContain("Private");
  expect(notify).not.toHaveBeenCalled();
  expect(fleet.car?.activity).toBeUndefined();
});
