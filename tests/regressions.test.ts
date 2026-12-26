import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { Fleet } from "../src/fleet.ts";
import { subscribe, type Connection } from "../src/mqtt.ts";
import { safeGrafanaUrl } from "../src/panel.ts";
import { view } from "../src/views.ts";
import { nodes } from "./dashboard.ts";

function createMediaMock(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener(_type: "change", listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: "change", listener: () => void) {
      listeners.delete(listener);
    },
  };
  vi.stubGlobal("matchMedia", () => query);
  return {
    listeners,
    setDark(next: boolean) {
      dark = next;
      for (const fn of listeners) fn();
    },
  };
}

function serialize(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, val) => (typeof val === "function" ? "[fn]" : val)),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.resetModules();
  vi.unstubAllGlobals();
});

test("same-worker light -> dark -> light round-trip, dark first-frame render and stop cleanup", async () => {
  const invalidate = vi.fn<() => void>();
  vi.stubGlobal("$metrix", {
    caniuse: async () => true,
    system: async () => "en-US",
    invalidate,
    secret: () => "",
    settings: { open: async () => {} },
    notify: () => {},
    openURL: () => {},
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const media = createMediaMock(true);
  const worker = (await import("../src/index.ts")).default;

  // First frame before lifecycle start must already honor dark matchMedia.
  const darkFirst = worker.render();
  expect(darkFirst.panel.props.theme).toBe("vantablack");

  media.setDark(false);
  const light1 = serialize(worker.render());
  expect(media.listeners.size).toBe(1);

  media.setDark(true);
  expect(invalidate).toHaveBeenCalled();
  const dark = serialize(worker.render());
  expect(dark).not.toEqual(light1);

  media.setDark(false);
  const light2 = serialize(worker.render());
  expect(light2).toEqual(light1);

  await worker.event("lifecycle", { type: "stop" });
  expect(media.listeners.size).toBe(0);
});

test("app.locale handles simplified/traditional/underscore locales and never stalls on errors", async () => {
  const cases: [string, boolean][] = [
    ["zh", true],
    ["zh-Hans", true],
    ["zh_CN", true],
    ["zh-SG", true],
    ["zh_Hans_CN", true],
    ["zh-Hant", false],
    ["zh_TW", false],
    ["zh-HK", false],
    ["en_US", false],
  ];
  for (const [locale, expectZh] of cases) {
    vi.resetModules();
    const invalidate = vi.fn<() => void>();
    vi.stubGlobal("$metrix", {
      caniuse: async () => true,
      system: async () => locale,
      invalidate,
      secret: () => "",
      settings: { open: async () => {} },
      notify: () => {},
      openURL: () => {},
    });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    const worker = (await import("../src/index.ts")).default;
    await worker.event("lifecycle", { type: "start" });
    const title = worker.render().tray.tooltip;
    expect(title).toBe(expectZh ? "连接 TeslaMate" : "Connect to TeslaMate");
    await worker.event("lifecycle", { type: "stop" });
  }

  vi.resetModules();
  const invalidate = vi.fn<() => void>();
  vi.stubGlobal("$metrix", {
    caniuse: async () => {
      throw new Error("unavailable");
    },
    system: async () => {
      throw new Error("unavailable");
    },
    invalidate,
    secret: () => "secret-only",
    settings: { open: async () => {} },
    notify: () => {},
    openURL: () => {},
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const worker = (await import("../src/index.ts")).default;
  await worker.event("lifecycle", { type: "start" });
  await worker.scheduled({ inputs: { broker: "tcp://192.0.2.10:1883" }, reason: "initial" });
  expect(worker.render().tray.tooltip).toContain("Check broker address, username and namespace");
  expect(invalidate).toHaveBeenCalled();
  await worker.event("lifecycle", { type: "stop" });
});

test("Linux omits notch in both empty and populated views", () => {
  const fleet = new Fleet("", false, () => {});
  vi.stubGlobal("$metrix", { platform: "linux" });
  const empty = view(fleet, false, false);
  expect("notch" in empty).toBe(false);
  expect(empty.notch).toBeUndefined();

  fleet.reset("connected");
  fleet.receive("teslamate/cars/1/battery_level", "80", false);
  const populated = view(fleet, false, false);
  expect("notch" in populated).toBe(false);
  expect(populated.notch).toBeUndefined();

  vi.stubGlobal("$metrix", { platform: "darwin" });
  expect(view(fleet, false, false).notch).toBeDefined();
});

test("localStorage throws never block scheduled startup, vehicle switching or unit toggling", async () => {
  const invalidate = vi.fn<() => void>();
  vi.stubGlobal("$metrix", {
    invalidate,
    secret: () => "",
    settings: { open: async () => {} },
    notify: () => {},
    openURL: () => {},
  });
  vi.stubGlobal("localStorage", {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("quota");
    },
  });
  const fleet = new Fleet("", false, () => {});
  fleet.reset("connected");
  fleet.receive("teslamate/cars/1/battery_level", "64", false);
  fleet.receive("teslamate/cars/1/est_battery_range_km", "320", false);
  fleet.receive("teslamate/cars/1/display_name", "Car A", false);
  fleet.receive("teslamate/cars/2/battery_level", "90", false);
  fleet.receive("teslamate/cars/2/display_name", "Car B", false);

  const rendered = view(fleet, false, false);
  const toggleBtn = nodes(rendered.panel).find(
    (node) => node.props.label === "Switch battery display",
  );
  expect(toggleBtn).toBeDefined();
  (toggleBtn!.props.onClick as () => void)();
  expect(fleet.range).toBe(true);
  expect(invalidate).toHaveBeenCalled();

  const switcher = nodes(rendered.panel).find((node) => node.props.popoverMenuButton);
  const menu = switcher!.props.popoverMenuButton as { onClick: () => void }[];
  menu[1].onClick();
  expect(fleet.selected).toBe("2");

  const worker = (await import("../src/index.ts")).default;
  await worker.scheduled({ inputs: { broker: "tcp://192.0.2.10:1883" }, reason: "initial" });
  await worker.event("lifecycle", { type: "stop" });
});

test("Grafana URL validation trims valid http/https URLs and blocks unsafe schemes or credentials", () => {
  expect(safeGrafanaUrl("  https://grafana.example.com/d/car  ")).toBe(
    "https://grafana.example.com/d/car",
  );
  expect(safeGrafanaUrl("http://192.0.2.10:3000")).toBe("http://192.0.2.10:3000/");
  for (const invalid of [
    "",
    "   ",
    "javascript:alert(1)",
    "ftp://192.0.2.10:3000",
    "http://user:pass@192.0.2.10:3000",
    "https://user@grafana.example.com",
    "http:///no-host",
    "not a url",
  ]) {
    expect(safeGrafanaUrl(invalid)).toBeUndefined();
  }

  const openURL = vi.fn<(url: string) => void>();
  vi.stubGlobal("$metrix", { openURL, platform: "darwin" });
  const fleet = new Fleet("", false, () => {});
  fleet.reset("connected");
  fleet.receive("teslamate/cars/1/battery_level", "50", false);

  const unsafeView = view(fleet, false, false, "http://user:pass@192.0.2.10:3000");
  expect(nodes(unsafeView.panel).find((n) => n.props.label === "Grafana")).toBeUndefined();

  const safeView = view(fleet, false, false, "  https://grafana.example.com/d/1  ");
  const grafanaBtn = nodes(safeView.panel).find((n) => n.props.label === "Grafana");
  expect(grafanaBtn).toBeDefined();
  (grafanaBtn!.props.onClick as () => void)();
  expect(openURL).toHaveBeenCalledWith("https://grafana.example.com/d/1");
});

test("oversized MQTT connect fields fail gracefully instead of throwing uncaught errors", async () => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP address");
  const states: Connection[] = [];
  const disconnected = new Promise<void>((resolve) => {
    const stop = subscribe(
      {
        host: "127.0.0.1",
        port: address.port,
        secure: false,
        username: "u".repeat(70000),
        password: "",
      },
      ["teslamate/cars/+/battery_level"],
      (state) => {
        states.push(state);
        if (state === "disconnected") {
          stop();
          resolve();
        }
      },
      () => {},
    );
  });
  try {
    await disconnected;
    expect(states).toContain("disconnected");
  } finally {
    server.close();
  }
});

test("UI contracts: tabular-nums, focusRingColor, widget color/background/snapshot and manifest", () => {
  vi.stubGlobal("$metrix", { platform: "darwin" });
  const emptyFleet = new Fleet("", false, () => {});
  const emptyView = view(emptyFleet, false, true);
  expect(emptyView.widget.small.props.background).toBe("#161b1a");
  for (const card of Object.values(emptyView.widget)) {
    const texts = nodes(card).filter((node) => node.type === "Text");
    expect(texts.length).toBeGreaterThan(0);
    for (const node of texts) {
      expect(node.props.color).toBeDefined();
      expect(node.props.textColor).toBeUndefined();
    }
    expect(JSON.stringify(card)).not.toContain("Snapshot");
    expect(JSON.stringify(card)).toContain("MQTT broker");
  }
  const setupBtn = nodes(emptyView.panel).find((n) => n.type === "ButtonBase");
  expect(setupBtn?.props.focusRingColor).toBe("#33cc99");

  const fleet = new Fleet("", false, () => {});
  fleet.reset("connected");
  fleet.receive("teslamate/cars/1/display_name", "Ruby", false);
  fleet.receive("teslamate/cars/1/battery_level", "64", false);
  fleet.receive("teslamate/cars/1/est_battery_range_km", "320", false);
  fleet.receive("teslamate/cars/1/charging_state", "Charging", false);
  fleet.receive("teslamate/cars/1/charger_power", "11", false);
  fleet.receive("teslamate/cars/1/time_to_full_charge", "0.5", false);
  fleet.receive("teslamate/cars/1/odometer", "12345", false);
  fleet.receive("teslamate/cars/1/tpms_pressure_fl", "2.9", false);
  fleet.receive("teslamate/cars/2/display_name", "Pearl", false);

  const rendered = view(fleet, false, false, "https://grafana.example.com");
  const panelButtons = nodes(rendered.panel).filter((n) => n.type === "ButtonBase");
  expect(panelButtons.length).toBeGreaterThanOrEqual(4);
  for (const btn of panelButtons) {
    expect(btn.props.focusRingColor).toBe("#087453");
  }

  for (const surface of [
    rendered.panel,
    rendered.notch!.expanded,
    rendered.notch!.compact.trailing,
    ...Object.values(rendered.widget),
  ]) {
    const numericTexts = nodes(surface).filter(
      (node) =>
        node.type === "Text" && typeof node.props.text === "string" && /\d/.test(node.props.text),
    );
    expect(numericTexts.length).toBeGreaterThan(0);
    for (const node of numericTexts) {
      expect(node.props.tw).toContain("tabular-nums");
    }
  }
  for (const card of Object.values(rendered.widget)) {
    const texts = nodes(card).filter((node) => node.type === "Text");
    expect(texts.length).toBeGreaterThan(0);
    for (const node of texts) {
      expect(node.props.color).toBeDefined();
      expect(node.props.textColor).toBeUndefined();
    }
    expect(JSON.stringify(card)).toMatch(/Snapshot \d{2}:\d{2}/);
  }

  const manifestXml = readFileSync(
    fileURLToPath(new URL("../build/teslamate.bar.xml", import.meta.url)),
    "utf8",
  );
  expect(manifestXml).toContain('version="0.5.3"');
  expect(manifestXml).toContain('min-app-version="0.6.0"');
  expect(manifestXml).toMatch(/apis="[^"]*\bnotification\b/);
  expect(manifestXml).toMatch(/<input name="broker"[^>]*required="true"/);
  expect(manifestXml).not.toContain("192.168.");
});
