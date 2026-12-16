import { artwork, chargeBar } from "./art.ts";
import { translator } from "./format.ts";
import type { Vehicle } from "./summary.ts";

type Node = { type: string; props: Record<string, unknown>; children: Node[] };
type Child = Node | false | undefined;
export function h(type: string, props: Record<string, unknown> = {}, ...children: Child[]): Node {
  return { type, props, children: children.filter((child): child is Node => !!child) };
}
export const space = () => h("Spacer");
export const text = (
  text: string,
  fontSize = 13,
  textColor = "primary",
  fontWeight = 400,
  maxLines = 1,
  tabular = /\d/.test(text),
) =>
  h("Text", {
    text,
    fontSize,
    textColor,
    fontWeight,
    maxLines,
    ...(tabular ? { tw: "tabular-nums" } : {}),
  });
export const widgetText = (
  text: string,
  fontSize = 13,
  color = "primary",
  fontWeight = 400,
  maxLines = 1,
  tabular = /\d/.test(text),
) =>
  h("Text", {
    text,
    fontSize,
    color,
    fontWeight,
    maxLines,
    ...(tabular ? { tw: "tabular-nums" } : {}),
  });
export const image = (src: string, width: number, height: number) =>
  h("Image", { src, width, height });
// Remote raster icons do not inherit textColor on all native surfaces.
const marks = {
  "lock-fill":
    "M5 9H19Q20 9 20 10V21Q20 22 19 22H5Q4 22 4 21V10Q4 9 5 9ZM6 11H18V20H6ZM7 9V7A5 5 0 0 1 17 7V9H15V7A3 3 0 0 0 9 7V9ZM11 14H13V17H11Z",
  "lock-unlock-line": "M5 10H19V22H5ZM7 10V7A5 5 0 0 1 17 7H15A3 3 0 0 0 9 7V10Z",
  "flashlight-fill": "M14 1L4 14H11L10 23L20 9H13Z",
  navigation: "M12 1L2 23L12 18L22 23Z",
  fan: "M11 12C6 4 12 0 15 2Q18 4 14 8L13 11C21 6 24 12 22 15Q20 18 16 14L13 13C18 21 12 24 9 22Q6 20 10 16L11 13C3 18 0 12 2 9Q4 6 8 10Z",
  sentry:
    "M12 1A11 11 0 1 0 12 23A11 11 0 1 0 12 1ZM12 3A9 9 0 1 1 12 21A9 9 0 1 1 12 3ZM12 6A6 6 0 1 0 12 18A6 6 0 1 0 12 6Z",
  tire: "M6 2Q-3 12 5 21H19Q27 12 18 2L16.5 3.5Q24 12 18 19H6Q0 12 7.5 3.5ZM11 6H13V13H11ZM11 15H13V17H11Z",
  "car-line":
    "M2 11L5 4H19L22 11V20H19V18H5V20H2ZM5 10H19L17.5 6H6.5ZM5 13V15H8V13ZM16 13V15H19V13Z",
  "moon-line": "M20 15A10 10 0 0 1 9 3A10 10 0 1 0 20 15Z",
  "alert-line": "M12 1L1 21H23ZM11 8V14H13V8ZM11 16V18H13V16Z",
  "arrow-down-s-line": "M4 9L6 7L12 13L18 7L20 9L12 17Z",
  "line-chart-line": "M2 3H4V19H22V21H2ZM5 15L11 8L15 11L21 4L22 6L15 14L11 11L6 17Z",
  "download-line": "M11 2H13V13L17 9L19 11L12 18L5 11L7 9L11 13ZM3 20H21V22H3Z",
  "cloud-off-line":
    "M1 3L3 1L23 21L21 23ZM7 7Q13 -1 18 9Q26 10 21 18L19 16Q22 11 16 11Q13 3 9 9ZM5 9L7 11Q0 16 8 17H14L16 19H6Q-2 16 5 9Z",
};
type IconName = keyof typeof marks;
const svg = (name: IconName) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="${marks[name]}"/></svg>`;
export const icon = (name: IconName, size: number, textColor: string) =>
  h("Icon", { svg: svg(name), width: size, height: size, textColor });
export const widgetIcon = (name: IconName, size: number, color: string) =>
  h("Icon", { svg: svg(name), size, color });
export const row = (...children: Child[]) =>
  h("Row", { alignItems: "center", gap: 7 }, ...children);
export function theme(zh: boolean, dark: boolean) {
  const t = translator(zh);
  const bg = dark ? "#161b1a" : "#f5f8f6",
    surface = dark ? "#242e2b" : "#e5eee9",
    fg = dark ? "#f2f7f5" : "#1e2c28",
    muted = dark ? "#afc1ba" : "#52645d";
  const green = dark ? "#33cc99" : "#087453",
    orange = dark ? "#ffaf68" : "#b34410";
  const line = (s: string, size = 13, color = fg, weight = 400, maxLines = 1) =>
    text(s, size, color, weight, maxLines);
  const wLine = (s: string, size = 13, color = fg, weight = 400, maxLines = 1) =>
    widgetText(s, size, color, weight, maxLines);
  const pair = (label: string, content: string) =>
    !!content && row(line(label, 13, muted), space(), line(content, 13, fg, 500));
  const stats = (...items: [string, string][]) => {
    const visible = items.filter(([, value]) => value);
    return (
      !!visible.length &&
      h(
        "Row",
        { gap: 8 },
        ...visible.map(([label, value]) =>
          h(
            "Column",
            { tw: "flex-1 min-w-0", gap: 3 },
            line(label, 12, muted),
            line(value, visible.length > 2 && value.length > 8 ? 15 : 18, fg, 600),
          ),
        ),
      )
    );
  };
  return { zh, dark, t, bg, surface, fg, muted, green, orange, line, wLine, pair, stats };
}
export type Theme = ReturnType<typeof theme>;

export function display(info: Vehicle, ui: Theme) {
  const { cached, alert, charging, done, soc, data } = info;
  const { green, orange, muted } = ui;
  const accent = cached ? muted : alert ? orange : charging || done ? green : ui.fg;
  return {
    ui,
    info,
    src: artwork(data),
    gauge: (width: number) =>
      soc !== undefined &&
      image(chargeBar(soc, info.charge.target, accent, ui.fg, width), width, 14),
    accent,
    statusColor: alert || charging || done ? accent : muted,
  };
}
export type Display = ReturnType<typeof display>;
