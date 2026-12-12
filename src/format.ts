export const translator = (zh: boolean) => (en: string, cn: string) => (zh ? cn : en);

export const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");
export function numeric(value?: string) {
  return value?.trim() && Number.isFinite(+value) ? +value : undefined;
}

export function percentage(value?: string) {
  const level = numeric(value);
  return level !== undefined && level >= 0 && level <= 100 ? level : undefined;
}

export type Translate = ReturnType<typeof translator>;
export function units(value: string | undefined, suffix: string, round = false) {
  const n = numeric(value);
  return n === undefined ? "" : (round ? Math.round(n) : n) + suffix;
}
export function toggle(value: string | undefined, yes: string, no: string) {
  return value === "true" ? yes : value === "false" ? no : "";
}

const pad = (value: number) => String(value).padStart(2, "0");

export function clock(at: number) {
  const date = new Date(at);
  const time = pad(date.getHours()) + ":" + pad(date.getMinutes());
  return date.toDateString() === new Date().toDateString()
    ? time
    : date.getMonth() + 1 + "/" + date.getDate() + " " + time;
}
