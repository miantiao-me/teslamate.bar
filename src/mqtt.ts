import { Buffer } from "node:buffer";
import net from "node:net";
import tls from "node:tls";

export function endpoint(address: string) {
  const match = /^(tcp|tls):\/\/(\[[a-f\d:]+\]|[\w.-]+):(\d{1,5})$/i.exec(address);
  if (!match || +match[3] < 1 || +match[3] > 65535) return;
  return {
    host: match[2].replace(/[[\]]/g, ""),
    port: +match[3],
    secure: match[1].toLowerCase() === "tls",
  };
}

function field(value: string) {
  const bytes = Buffer.from(value);
  if (bytes.length > 65535) throw Error("MQTT field too long");
  return Buffer.concat([Buffer.from([bytes.length >> 8, bytes.length]), bytes]);
}

function packet(type: number, ...fields: Buffer[]) {
  const data = Buffer.concat(fields);
  const header = [type];
  let length = data.length;
  do {
    header.push((length % 128) | (length >= 128 ? 128 : 0));
    length >>>= 7;
  } while (length);
  return Buffer.concat([Buffer.from(header), data]);
}

// A TCP read can end inside a length prefix or contain many retained publications.
export function decoder(receive: (type: number, body: Buffer) => void) {
  let tail: Buffer = Buffer.alloc(0);
  return (chunk: Buffer) => {
    tail = Buffer.concat([tail, chunk]);
    while (tail.length >= 2) {
      let i = 1,
        length = 0;
      for (;;) {
        if (i > 3) throw Error("Oversized MQTT packet");
        if (i === tail.length) return;
        const byte = tail[i];
        length += (byte & 127) << (7 * (i - 1));
        i++;
        if (byte < 128) break;
      }
      if (length > 65536) throw Error("Oversized MQTT packet");
      if (tail.length < i + length) return;
      receive(tail[0], tail.subarray(i, i + length));
      tail = tail.subarray(i + length);
    }
  };
}

export type Broker = NonNullable<ReturnType<typeof endpoint>> & {
  username: string;
  password: string;
};

export type Connection = "connecting" | "connected" | "denied" | "disconnected";
export function subscribe(
  broker: Broker,
  topics: string[],
  status: (state: Connection) => void,
  message: (topic: string, value: string, retained: boolean) => void,
) {
  const { host, port, secure, username, password } = broker;
  let socket: net.Socket | undefined, retry: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let delay = 1000;
  function close() {
    clearTimeout(retry);
    clearInterval(heartbeat);
    const old = socket;
    socket = undefined;
    old?.destroy();
  }
  function fail(state: Connection = "disconnected") {
    close();
    status(state);
    if (state !== "denied") {
      retry = setTimeout(open, delay);
      delay = Math.min(60000, delay * 2);
    }
  }
  function open() {
    status("connecting");
    let client: net.Socket;
    try {
      client = secure
        ? tls.connect({ host, port, ...(net.isIP(host) ? {} : { servername: host }) })
        : net.connect({ host, port });
    } catch {
      fail();
      return;
    }
    socket = client;
    let phase: "connect" | "subscribe" | "ready" | "ping" = "connect";
    // MQTT permits the broker to send a matching PUBLISH before SUBACK.
    const early: Parameters<typeof message>[] = [];
    client.on("error", () => {
      if (socket === client) fail();
    });
    client.on("close", () => {
      if (socket === client) fail();
    });
    client.on(secure ? "secureConnect" : "connect", () => {
      if (socket !== client) return;
      try {
        const id = "metrix" + Math.random().toString(36).slice(2);
        client.write(
          packet(
            0x10,
            field("MQTT"),
            Buffer.from([4, 2 | (username ? 128 : 0) | (password ? 64 : 0), 0, 60]),
            field(id),
            ...(username ? [field(username)] : []),
            ...(password ? [field(password)] : []),
          ),
        );
      } catch {
        fail();
      }
    });
    const parse = decoder((header, body) => {
      if (socket !== client) return;
      if (phase === "connect") {
        if (header !== 0x20 || body.length !== 2) throw Error("Expected CONNACK");
        if (body[1] !== 0) return fail(body[1] === 3 ? "disconnected" : "denied");
        phase = "subscribe";
        // MQTT 3.1.1, clean session, one QoS 0 subscription per permitted field.
        client.write(
          packet(
            0x82,
            Buffer.from([0, 1]),
            ...topics.flatMap((topic) => [field(topic), Buffer.from([0])]),
          ),
        );
      } else if (header === 0x90) {
        // A read-only account can grant the original fields and deny newer topics.
        if (
          phase !== "subscribe" ||
          body.readUInt16BE(0) !== 1 ||
          body.length !== topics.length + 2 ||
          !body.subarray(2).includes(0) ||
          body.subarray(2).some((code) => code !== 0 && code !== 0x80)
        )
          return fail("denied");
        phase = "ready";
        delay = 1000;
        status("connected");
        for (const publication of early) message(...publication);
        early.length = 0;
      } else if ((header & 0xf6) === 0x30) {
        const end = 2 + body.readUInt16BE(0);
        if (end > body.length) throw Error("Invalid topic");
        const data: Parameters<typeof message> = [
          body.toString("utf8", 2, end),
          body.toString("utf8", end),
          !!(header & 1),
        ];
        if (phase === "ready" || phase === "ping") message(...data);
        else if (early.length < 1024) early.push(data);
        else throw Error("Too many early publications");
      } else if (header === 0xd0 && !body.length && phase === "ping") phase = "ready";
      else throw Error("Unexpected packet");
    });
    client.on("data", (chunk) => {
      if (socket !== client) return;
      try {
        parse(chunk);
      } catch {
        fail();
      }
    });
    heartbeat = setInterval(() => {
      if (phase !== "ready") return fail();
      phase = "ping";
      try {
        client.write(Buffer.from([0xc0, 0]));
      } catch {
        fail();
      }
    }, 25000);
  }
  open();
  return close;
}
