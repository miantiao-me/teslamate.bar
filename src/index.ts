import { openings } from "./openings.ts";
import { restore } from "./snapshot.ts";
import { endpoint, subscribe } from "./mqtt.ts";
import { Fleet, carName, type Alert, type Car } from "./fleet.ts";
import { view } from "./views.ts";

interface Inputs {
  broker?: string;
  username?: string;
  namespace?: string;
  navigation?: boolean;
  alerts?: boolean;
  attention?: boolean;
  geofence?: boolean;
  grafana?: string;
}
let inputs: Inputs = {};
let fleet = new Fleet("", false, notify);
type Lifecycle =
  | { phase: "stopped" | "starting" | "ready" }
  | { phase: "running"; close: () => void };
let lifecycle: Lifecycle = { phase: "stopped" };
let prepared: { address: NonNullable<ReturnType<typeof endpoint>>; save: () => void } | undefined;
let zh = false;
let theme: ReturnType<typeof matchMedia> | undefined;

function notify(car: Car, reason: Alert) {
  if (reason === "tire" || reason === "open") {
    const body =
      reason === "tire"
        ? zh
          ? "胎压警告，请检查轮胎"
          : "Tire pressure warning"
        : openings(car.data, zh).open.join(zh ? "、" : ", ") + (zh ? "未关闭" : " still open");
    $metrix.notify(carName(car), body);
    return;
  }
  if (inputs.alerts === false) return;
  const messages = {
    Complete: zh ? "充电完成" : "Charging complete",
    NoPower: zh ? "充电电源中断" : "Charging power lost",
    unlocked: zh ? "车辆仍未上锁" : "Vehicle still unlocked",
  };
  $metrix.notify(carName(car), messages[reason]);
}

function disconnect() {
  if (lifecycle.phase !== "running") return;
  lifecycle.close();
  lifecycle = { phase: "ready" };
  fleet.reset("disconnected");
}

function start() {
  if (lifecycle.phase !== "ready" || !prepared) return;
  const { address, save } = prepared;
  let password = "";
  try {
    password = $metrix.secret("password");
  } catch {
    /* Anonymous brokers need no password. */
  }
  if (password && !inputs.username) {
    fleet.state = "invalid";
    return;
  }
  // The broker can keep answering pings after TeslaMate has stopped publishing.
  const clock = setInterval(() => {
    if (fleet.car || fleet.needsHelp) $metrix.invalidate();
  }, 60000);
  let redraw: ReturnType<typeof setTimeout> | undefined;
  const stop = subscribe(
    { ...address, username: inputs.username ?? "", password },
    fleet.topics,
    (state) => {
      fleet.reset(state);
      $metrix.invalidate();
    },
    (topic, value, retained) => {
      fleet.receive(topic, value, retained);
      redraw ??= setTimeout(() => {
        redraw = undefined;
        save();
        $metrix.invalidate();
      }, 100);
    },
  );
  lifecycle = {
    phase: "running",
    close() {
      clearInterval(clock);
      clearTimeout(redraw);
      stop();
      save();
    },
  };
}

export default {
  async scheduled(env: { inputs: Inputs; reason: string }) {
    disconnect();
    prepared = undefined;
    inputs = env.inputs;
    const next = new Fleet(inputs.namespace ?? "", !!inputs.navigation, notify, {
      attention: inputs.attention,
      geofence: inputs.geofence,
    });
    fleet = next;
    if (!inputs.broker) return;
    const address = endpoint(inputs.broker);
    if (!address || /[+#/\0]/.test(inputs.namespace ?? "")) {
      fleet.state = "invalid";
      return;
    }
    const save = await restore(next, inputs.broker, inputs.username ?? "");
    if (fleet !== next) return;
    fleet.selected = localStorage.getItem("vehicle") ?? "";
    fleet.range = localStorage.getItem("unit") === "km";
    prepared = { address, save };
    start();
  },
  async event(name: string, payload: { type?: string }) {
    if (name === "lifecycle" && payload.type === "start") {
      if (lifecycle.phase !== "stopped") return;
      const starting = { phase: "starting" } as const;
      lifecycle = starting;
      const locale = await $metrix.system("app.locale");
      if (lifecycle !== starting) return;
      zh = /^zh(?:$|-(?:hans|cn|sg)(?:-|$))/i.test(locale);
      if (!theme && typeof matchMedia === "function") {
        theme = matchMedia("(prefers-color-scheme: dark)");
        theme.addEventListener("change", () => $metrix.invalidate());
      }
      lifecycle = { phase: "ready" };
      start();
    } else if (name === "lifecycle" && payload.type === "collapse") {
      fleet.tab = undefined;
    } else if (name === "lifecycle" && payload.type === "stop") {
      disconnect();
      lifecycle = { phase: "stopped" };
    } else if (
      name === "system" &&
      (payload.type === "network.change" || payload.type === "power.resume")
    ) {
      disconnect();
      start();
    }
  },
  render() {
    return view(fleet, zh, theme?.matches ?? false, inputs.grafana);
  },
};
