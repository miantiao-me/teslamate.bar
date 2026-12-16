import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { test, expect, vi } from "vite-plus/test";
import { endpoint, subscribe, decoder, type Connection } from "../src/mqtt.ts";

test("broker addresses require an explicit permitted transport, host and port", () => {
  expect(endpoint("tls://garage.local:8883")).toEqual({
    host: "garage.local",
    secure: true,
    port: 8883,
  });
  expect(endpoint("tcp://[::1]:1883")?.host).toBe("::1");
  for (const bad of [
    "tcp://user:pw@host:1883",
    "http://localhost:4000",
    "tcp://local:70000",
    "tcp://host:0",
    "tls://host:8883/foo",
  ])
    expect(endpoint(bad)).toBeUndefined();
});

test("fragmented length and body followed by a second packet", () => {
  const events: number[] = [];
  const parse = decoder((kind, body) => events.push(kind, body.length));
  parse(Buffer.from([0x31, 0x80]));
  parse(Buffer.from([1, 0]));
  parse(Buffer.concat([Buffer.alloc(127), Buffer.from([0xd0, 0])]));
  expect(events).toEqual([0x31, 128, 0xd0, 0]);
  expect(() => parse(Buffer.from([0x30, 255, 255, 255, 255]))).toThrow(/Oversized MQTT packet/);
});

test.each([false, true])(
  "publishes before SUBACK and during a ping survive partial access (%s)",
  async (partial) => {
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Expected TCP address");
    const states: Connection[] = [];
    const received: [string, string, boolean][] = [];
    const topic = "teslamate/cars/1/battery_level";
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    const publication = (header: number, value: string) =>
      Buffer.concat([
        Buffer.from([header, topic.length + 4, 0, topic.length]),
        Buffer.from(topic + value),
      ]);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const stop = subscribe(
      {
        host: "127.0.0.1",
        port: address.port,
        secure: false,
        username: "demo",
        password: "sample",
      },
      partial ? [topic, "teslamate/cars/1/charger_phases"] : [topic],
      (state) => states.push(state),
      (...item) => {
        received.push(item);
        if (received.length === 2) vi.advanceTimersByTime(25000);
        if (received.length === 3) resolve();
      },
    );
    let peer: Socket | undefined;
    const seenConnect: string[] = [];
    const seenSub: [number, string][] = [];
    try {
      const [socket] = (await once(server, "connection")) as [Socket];
      peer = socket;
      socket.on("error", reject);
      socket.on(
        "data",
        decoder((type, body) => {
          try {
            if (type === 0x10) {
              seenConnect.push(body.toString());
              socket.write(Buffer.from([32, 2, 0, 0]));
            } else if (type === 0xc0) {
              socket.write(Buffer.concat([publication(0x30, "65"), Buffer.from([0xd0, 0])]));
            } else {
              seenSub.push([type, body.toString("utf8", 4, 4 + topic.length)]);
              socket.write(
                Buffer.concat([
                  publication(0x31, "63"),
                  Buffer.from(partial ? [0x90, 4, 0, 1, 0, 0x80] : [0x90, 3, 0, 1, 0]),
                  publication(0x30, "64"),
                ]),
              );
            }
          } catch (error) {
            reject(error);
          }
        }),
      );
      await promise;
      expect(seenConnect[0]).toContain("MQTT");
      expect(seenConnect[0]).toContain("demo");
      expect(seenConnect[0]).toContain("sample");
      expect(seenSub).toEqual([[0x82, topic]]);
      expect(states).toEqual(["connecting", "connected"]);
      expect(received).toEqual([
        [topic, "63", true],
        [topic, "64", false],
        [topic, "65", false],
      ]);
    } finally {
      stop();
      vi.useRealTimers();
      peer?.destroy();
      server.close();
    }
  },
);
