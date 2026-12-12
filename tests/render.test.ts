import { test, expect, vi, afterEach } from "vite-plus/test";
import { Fleet, focus } from "../src/fleet.ts";
import { view } from "../src/views.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(navigation = false) {
  const alert = vi.fn();
  const fleet = new Fleet("garage", navigation, alert);
  fleet.reset("connected");
  const send = (key: string, data: string, retained = false, id = "1") =>
    fleet.receive("teslamate/garage/cars/" + id + "/" + key, data, retained);
  return { fleet, send, alert };
}

test("only the configured namespace and non-sensitive fields are used by default", () => {
  const { fleet, send } = setup();
  expect(fleet.topics.join("\n")).not.toMatch(
    /vin|longitude|latitude|location|active_route|geofence|#/,
  );
  fleet.receive("teslamate/cars/1/state", "charging", false);
  send("vin", "private");
  send("active_route", '{"destination":"Home","minutes_to_arrival":5}');
  expect(fleet.cars.size).toBe(0);
  send("state", "asleep", true);
  send("battery_level", "0", true);
  expect(view(fleet, false, true).tray.title).toBe("0%");
  expect(view(fleet, false, true).tray.tooltip).toContain("Last known");
  send("healthy", "true");
  expect(view(fleet, false, true).tray.tooltip).toContain("Asleep");
  send("battery_level", "");
  expect(view(fleet, false, true).tray.title).toBe("");
  fleet.reset("disconnected");
  expect(view(fleet, true, true).tray.tooltip).toContain("MQTT 已断开");
});

test("only live charging transitions notify, with stopped and missing data kept distinct", () => {
  const { fleet, send, alert } = setup();
  send("charging_state", "Complete", true);
  send("healthy", "true");
  expect(fleet.car?.activity).toBeUndefined();
  send("charging_state", "Charging");
  send("charging_state", "Stopped");
  send("charging_state", "NoPower");
  expect(alert).not.toHaveBeenCalled();
  send("charging_state", "Charging");
  send("charging_state", "Complete");
  send("charging_state", "Complete");
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert.mock.calls[0][1]).toBe("Complete");
  fleet.reset("disconnected");
  fleet.reset("connected");
  send("charging_state", "Complete", true);
  send("charging_state", "Charging", true);
  send("charging_state", "NoPower");
  expect(alert.mock.calls.map((call) => call[1])).toEqual(["Complete", "NoPower"]);
  send("charging_state", "Charging");
  send("healthy", "false");
  send("charging_state", "Complete");
  expect(alert).toHaveBeenCalledTimes(2);
});

test("unlocked alerts require an unoccupied online car, cancel on lock or disconnect", () => {
  vi.useFakeTimers();
  const { fleet, send, alert } = setup();
  send("state", "online", true);
  send("locked", "false", true);
  send("is_user_present", "false", true);
  send("healthy", "true");
  vi.advanceTimersByTime(120000);
  expect(alert).not.toHaveBeenCalled();
  send("is_user_present", "false");
  vi.advanceTimersByTime(119000);
  send("locked", "true");
  vi.advanceTimersByTime(1000);
  expect(alert).not.toHaveBeenCalled();
  send("locked", "false");
  vi.advanceTimersByTime(120000);
  expect(alert).toHaveBeenCalledTimes(1);
  send("locked", "true");
  send("locked", "false");
  fleet.reset("disconnected");
  vi.advanceTimersByTime(120000);
  expect(alert).toHaveBeenCalledTimes(1);
});

test("navigation is opt-in, drops coordinates, and yields to charging and offline state", () => {
  vi.useFakeTimers();
  const { fleet, send } = setup(true);
  send("state", "driving");
  send("active_route", '{"destination":"Home","latitude":22,"minutes_to_arrival":12.1}');
  expect(fleet.car?.route).toEqual({
    destination: "Home",
    minutes: 13,
    at: Date.now() + 13 * 60000,
  });
  expect(view(fleet, false, true).tray.tooltip).toContain("Home · 13 min");
  send("charging_state", "Charging");
  expect(focus(fleet.car!)).toBe("Charging");
  send("state", "offline");
  expect(fleet.car?.activity).toBeUndefined();
  send("active_route", "");
  expect(fleet.car?.route).toBeUndefined();
});

test("battery display and selected car are shared by the panel and tray", () => {
  const { fleet, send } = setup();
  vi.stubGlobal("$metrix", { invalidate: vi.fn() });
  vi.stubGlobal("localStorage", { setItem: vi.fn() });
  send("battery_level", "64");
  send("est_battery_range_km", "331.2");
  send("display_name", "Ruby");
  send("charging_state", "Charging");
  send("time_to_full_charge", "0.58");
  send("display_name", "Pearl", true, "2");
  send("battery_level", "88", true, "2");
  const render = () => view(fleet, true, true);
  expect(render().tray.tooltip).toContain("35 分钟");
  function click(label: string) {
    const buttons = render().panel.children.flatMap((node) => [
      node,
      ...node.children,
      ...node.children.flatMap((n) => n.children),
    ]);
    const button = buttons.find((node) => node.props.label === label)!;
    (button.props.onClick as () => void)();
  }
  click("切换电量显示");
  expect(render().tray.title).toBe("331 km");
  send("tpms_pressure_fl", "2.9");
  click("胎压");
  expect(JSON.stringify(render().panel)).toContain("2.9 bar");
  const menu = render().panel.children[0].children[0].props.popoverMenuButton as {
    onClick(): void;
  }[];
  menu[1].onClick();
  expect(render().tray.title).toBe("88%");
  expect(render().tray.tooltip).toContain("Pearl");
  expect(JSON.stringify(render().widget)).not.toContain("Ruby");
});

test("a responsive broker alone cannot keep an old charging ETA live", () => {
  vi.useFakeTimers();
  const { fleet, send } = setup();
  send("charging_state", "Charging");
  send("time_to_full_charge", "0.5");
  expect(view(fleet, false, false).tray.tooltip).toContain("30 min left");
  vi.advanceTimersByTime(5 * 60000);
  const stale = view(fleet, false, false);
  expect(stale.tray.tooltip).toContain("Last known");
  expect(stale.tray.tooltip).not.toContain("30 min left");
  expect(stale.notch).not.toHaveProperty("activity");
  send("healthy", "true");
  expect(view(fleet, false, false).tray.tooltip).toContain("30 min left");
});

test("a broker replaying only rated range gives a useful tray and no empty controls", () => {
  const { fleet, send } = setup();
  send("rated_battery_range_km", "302.6", true);
  for (const zh of [true, false]) {
    const result = view(fleet, zh, false);
    expect(result.tray.title).toBe("303 km");
    expect(JSON.stringify(result)).not.toContain("—");
    expect(JSON.stringify(result.panel)).toContain(zh ? "额定续航" : "Rated range");
    expect(JSON.stringify(result.panel)).not.toContain("ButtonBase");
  }
  send("healthy", "true");
  expect(view(fleet, true, false).tray.title).toBe("303 km");
  send("battery_level", "0");
  expect(view(fleet, true, false).tray.title).toBe("0%");
});

test("all sparse messages render independently without placeholder rows", () => {
  const { fleet } = setup();
  for (const topic of fleet.topics) {
    const { fleet: only } = setup();
    only.receive(
      topic.replace("+", "1"),
      /open|locked|_on|healthy/.test(topic) ? "false" : "0",
      true,
    );
    expect(JSON.stringify(view(only, false, true)), topic).not.toContain("—");
  }
});

test("a range-only panel prioritizes the reading and keeps the live status visible once", () => {
  const { fleet, send } = setup();
  send("rated_battery_range_km", "312.8", true);
  send("healthy", "true");
  const { panel } = view(fleet, true, true);
  const texts = panel.children
    .flatMap((row) => row.children)
    .filter((child) => child.type === "Text");
  const largest = texts.sort((a, b) => Number(b.props.fontSize) - Number(a.props.fontSize))[0];
  expect(largest.props.text).toBe("313");
  expect(JSON.stringify(panel).match(/等待更多数据/g)).toHaveLength(1);
  expect(JSON.stringify(panel)).toContain("额定续航");
  send("model", "3");
  send("battery_level", "78");
  send("tpms_soft_warning_fl", "true");
  const warning = view(fleet, true, false).panel;
  expect(JSON.stringify(warning)).toContain("胎压警告");
  expect(JSON.stringify(warning)).toContain("78%");
});

test("the vehicle view groups confirmed closures and names only reported openings", () => {
  const { fleet, send } = setup();
  send("locked", "true");
  send("sentry_mode", "true");
  const panel = (zh = true) => JSON.stringify(view(fleet, zh, true).panel);
  for (const part of ["doors", "windows", "frunk", "trunk"]) send(part + "_open", "false");
  expect(panel().match(/已关闭/g)).toHaveLength(1);
  expect(panel()).toContain("均已关闭");
  expect(panel(false)).toContain("Doors, windows, frunk and trunk closed");
  send("windows_open", "true");
  send("trunk_open", "true");
  expect(panel()).toContain("车窗、后备厢未关闭");
  expect(panel()).toContain("车门、前备厢已关闭");
  expect(panel()).not.toContain("均已关闭");
  send("windows_open", "");
  send("trunk_open", "nil");
  expect(panel()).not.toMatch(/均已关闭|车窗|后备厢/);
  expect(panel()).toContain("已上锁");
  expect(panel()).toContain("哨兵模式");
});

test("the large widget reserves the second battery indicator for charging", () => {
  const { fleet, send } = setup();
  send("battery_level", "75");
  send("state", "online");
  const widget = () => JSON.stringify(view(fleet, false, false).widget.large);
  expect(widget()).toContain("75%");
  expect(widget()).not.toContain("Progress");
  send("charging_state", "Charging");
  expect(widget()).toContain("Progress");
  send("charging_state", "Disconnected");
  expect(widget()).not.toContain("Progress");
});

test("a logger outage interrupts the continuous two-minute unlocked period", () => {
  vi.useFakeTimers();
  const { send, alert } = setup();
  send("state", "online");
  send("is_user_present", "false");
  send("locked", "false");
  vi.advanceTimersByTime(119000);
  send("healthy", "false");
  send("locked", "true");
  send("locked", "false");
  send("healthy", "true");
  send("locked", "false");
  vi.advanceTimersByTime(1000);
  expect(alert).not.toHaveBeenCalled();
  vi.advanceTimersByTime(119000);
  expect(alert).toHaveBeenCalledTimes(1);
});

test("a retained correction cancels an obsolete reminder without creating one", () => {
  vi.useFakeTimers();
  const { send, alert } = setup();
  send("state", "online");
  send("locked", "false");
  send("is_user_present", "false");
  send("locked", "true", true);
  vi.advanceTimersByTime(120000);
  expect(alert).not.toHaveBeenCalled();
});

test("the small widget hides a saved lock until the current connection reports it", () => {
  vi.useFakeTimers();
  const { fleet, send } = setup();
  const hasLock = () =>
    view(fleet, true, true).widget.small.children.some((row) =>
      row.children.some((child) => child.type === "Icon"),
    );
  send("locked", "true");
  expect(hasLock()).toBe(true);
  fleet.reset("connected");
  send("healthy", "true");
  expect(hasLock()).toBe(false);
  send("locked", "false", true);
  expect(hasLock()).toBe(true);
  vi.advanceTimersByTime(300000);
  expect(hasLock()).toBe(false);
});

test("widgets keep the only available range and adapt when charge telemetry arrives", () => {
  const { fleet, send } = setup();
  send("est_battery_range_km", "321.4");
  const render = () => view(fleet, false, false).widget;
  for (const widget of Object.values(render())) {
    expect(JSON.stringify(widget).match(/321 km/g)).toHaveLength(1);
  }
  send("model", "3");
  send("battery_level", "9");
  send("inside_temp", "24");
  const parked = JSON.stringify(render().medium);
  expect(parked).toContain("9%");
  expect(parked).toContain("321 km");
  expect(parked).toContain("24°C");
  send("charge_limit_soc", "80");
  send("time_to_full_charge", "0.58");
  send("charging_state", "Charging");
  const charging = JSON.stringify(render().medium);
  expect(charging).toContain("Target 80%");
  expect(charging).toContain("35 min left");
  expect(charging).not.toContain("321 km");
  fleet.range = true;
  expect(JSON.stringify(render().medium).match(/321 km/g)).toHaveLength(1);
});

test("the panel and large widget round and group the same mileage", () => {
  const { fleet, send } = setup();
  send("odometer", "14531.8");
  const { panel, widget } = view(fleet, false, true);
  expect(JSON.stringify(panel)).toContain("14,532 km");
  expect(JSON.stringify(widget.large)).toContain("14,532 km");
});
