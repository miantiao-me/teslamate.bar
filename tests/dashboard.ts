import { afterEach, vi } from "vite-plus/test";
import { Fleet } from "../src/fleet.ts";
import { view } from "../src/views.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

export function dashboard(optIn = true) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 8, 20, 0));
  const alert = vi.fn<(...args: unknown[]) => void>();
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

type Node = ReturnType<typeof view>["panel"];
export function nodes(root: Node): Node[] {
  return [root, ...root.children.flatMap(nodes)];
}
