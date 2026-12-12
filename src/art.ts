import { vehicleModel, paint, rim } from "./appearance.ts";
import type { Values } from "./fleet.ts";
import s from "./vehicles/s.png?inline";
import three from "./vehicles/3.png?inline";
import x from "./vehicles/x.png?inline";
import y from "./vehicles/y.png?inline";
import truck from "./vehicles/truck.png?inline";

const vehicles = { "Model S": s, "Model 3": three, "Model X": x, "Model Y": y, Cybertruck: truck };
const finishes = { aero: 0.71, mesh: 0.93, split: 1.18, sport: 1.42, turbine: 0.59 };

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

// The sprites share their compressed pixels across all paints. Only the 256-color
// PNG palette and its CRC change. Leave the rest of the base64 payload untouched.
const paletteStart = 41; // PNG signature, IHDR, PLTE length and tag
const paletteEnd = paletteStart + 256 * 3;
const headerLength = Math.ceil((paletteEnd + 4) / 3) * 4;

function colorize(src: string, d: Values) {
  const color = paint(d.exterior_color);
  const [, light, mid, shadow] = color ?? ["", "#ccd2d9", "#79838d", "#343b42"];
  const stops = ["#08090b", shadow, mid, light, "#ffffff"].map(rgb);
  const style = rim(d.wheel_type);
  const diameter = style && Number(d.wheel_type?.match(/18|19|20|21|22/)?.[0]);
  const size = diameter || 20;
  const prefix = src.indexOf(",") + 1;
  const end = prefix + headerLength;
  const header = Uint8Array.from(atob(src.slice(prefix, end)), (c) => c.charCodeAt(0));
  for (let i = paletteStart; i < paletteEnd; i += 3) {
    const r = header[i],
      g = header[i + 1],
      b = header[i + 2];
    // Blue encodes alloy brightness and concentric bands for rim sizes.
    if (b > 185 && g < 130 && r < 145) {
      const tire = g > 82 ? size < 21 : g > 40 && size < 19;
      const value = Math.min(
        251,
        Math.round((r / 0.46) * (tire ? 0.24 : style ? finishes[style] : 1)),
      );
      header.set([value, value + 1, value + 3], i);
    } else if (r > Math.max(g, b) + 17 && r > 25) {
      const tone = Math.min(3.99, r / 98 + Math.min(g, b) / 147);
      const n = Math.floor(tone);
      for (let c = 0; c < 3; c++)
        header[i + c] = Math.round(stops[n][c] + (stops[n + 1][c] - stops[n][c]) * (tone - n));
    } else if (r > g + 5 && r > b + 5) {
      header.fill(Math.round((r + g + b) / 3), i, i + 3);
    }
  }
  let crc = -1;
  for (const byte of header.subarray(paletteStart - 4, paletteEnd)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  new DataView(header.buffer).setUint32(paletteEnd, ~crc);
  return src.slice(0, prefix) + btoa(String.fromCharCode(...header)) + src.slice(end);
}

let last: { key: string; src: string } | undefined;
export function artwork(d: Values) {
  const model = vehicleModel(d.model);
  if (!model) return;
  const key = JSON.stringify([model, d.exterior_color, d.wheel_type]);
  if (key !== last?.key) last = { key, src: colorize(vehicles[model], d) };
  return last.src;
}

export function battery(level: number, fill: string) {
  return (
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="26" viewBox="0 0 56 26"><rect width="50" height="26" rx="5" fill="#81868a" opacity=".32"/><rect width="${Math.min(100, Math.max(0, level)) / 2}" height="26" rx="4" fill="${fill}"/><rect x="52" y="7" width="4" height="12" rx="2" fill="#8b9097"/></svg>`,
    )
  );
}

export function chargeBar(level: number, limit: number | undefined, accent: string, ink: string) {
  const marker =
    limit !== undefined && limit > 0 && limit <= 100
      ? `<rect x="${Math.round((314 * limit) / 100)}" width="2" height="12" rx="1" fill="${ink}"/>`
      : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="632" height="24" viewBox="0 0 316 12"><rect y="3" width="316" height="6" rx="3" fill="${ink}" opacity=".15"/><rect y="3" width="${Math.min(100, Math.max(0, level)) * 3.16}" height="6" rx="3" fill="${accent}"/>${marker}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
