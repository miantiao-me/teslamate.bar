import { afterEach, expect, test, vi } from "vite-plus/test";
import { subscribe } from "../src/mqtt.ts";

vi.mock("../src/mqtt.ts", async (original) => ({
  ...(await original<typeof import("../src/mqtt.ts")>()),
  subscribe: vi.fn<typeof subscribe>(),
}));

const config = { inputs: { broker: "tcp://garage:1883" }, reason: "initial" };
async function setup() {
  const stop = vi.fn<() => void>();
  const connect = vi.mocked(subscribe).mockReturnValue(stop);
  const invalidate = vi.fn<() => void>();
  const system = vi.fn<() => Promise<string>>(async () => "en");
  vi.stubGlobal("$metrix", { system, invalidate, secret: () => "" });
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: vi.fn<(key: string, value: string) => void>(),
  });
  const worker = (await import("../src/index.ts")).default;
  const event = (type: string) => worker.event("lifecycle", { type });
  return { connect, stop, worker, event, invalidate };
}

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.resetModules();
  vi.unstubAllGlobals();
});

test.each(["start", "scheduled"])(
  "one subscription regardless of which arrives first: %s",
  async (first) => {
    vi.useFakeTimers();
    const { connect, stop, worker, event, invalidate } = await setup();
    const start = () => event("start");
    const schedule = () => worker.scheduled(config);
    await (first === "start" ? start : schedule)();
    expect(connect).not.toHaveBeenCalled();
    await (first === "start" ? schedule : start)();
    await start();
    expect(connect).toHaveBeenCalledTimes(1);
    const receive = connect.mock.calls[0][3];
    receive("teslamate/cars/1/battery_level", "55", true);
    receive("teslamate/cars/1/battery_level", "54", false);
    vi.advanceTimersByTime(100);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(worker.render().tray.title).toBe("54%");
    await worker.event("system", { type: "power.resume" });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(2);
    await event("stop");
    expect(stop).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("stop during locale lookup cannot reopen a socket", async () => {
  vi.useFakeTimers();
  const { worker, connect, event } = await setup();
  await worker.scheduled(config);
  const pending = event("start");
  await event("stop");
  await pending;
  expect(connect).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test("starting during cache restore waits for the baseline before subscribing", async () => {
  vi.useFakeTimers();
  const { worker, connect, event } = await setup();
  const digest = () =>
    new Promise<ArrayBuffer>((resolve) => setTimeout(() => resolve(new ArrayBuffer(32)), 1));
  vi.stubGlobal("crypto", { subtle: { digest } });
  const restoring = worker.scheduled(config);
  await event("start");
  expect(connect).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  await restoring;
  expect(connect).toHaveBeenCalledTimes(1);
  await event("stop");
});

test("a slow snapshot from a previous broker cannot replace the active subscription", async () => {
  vi.useFakeTimers();
  const { worker, connect, event } = await setup();
  const digest = vi
    .fn<() => Promise<ArrayBuffer>>()
    .mockResolvedValue(new ArrayBuffer(32))
    .mockImplementationOnce(
      () =>
        new Promise<ArrayBuffer>((resolve) => setTimeout(() => resolve(new ArrayBuffer(32)), 10)),
    );
  vi.stubGlobal("crypto", { subtle: { digest } });
  await event("start");
  const pending = worker.scheduled(config);
  await worker.scheduled({ ...config, inputs: { broker: "tcp://second:1883" } });
  vi.advanceTimersByTime(10);
  await pending;
  expect(connect).toHaveBeenCalledTimes(1);
  expect(connect.mock.calls[0][0].host).toBe("second");
  await worker.event("system", { type: "network.change" });
  expect(connect.mock.calls[1][0].host).toBe("second");
  await event("stop");
});
