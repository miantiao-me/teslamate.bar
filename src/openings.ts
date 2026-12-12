import type { Values } from "./fleet.ts";

const positions = ["driver_front", "driver_rear", "passenger_front", "passenger_rear"] as const;
export const openingFields = [
  ...positions.map((p) => `${p}_door_open` as const),
  ...positions.map((p) => `${p}_window_open` as const),
  "sun_roof_state",
  "sun_roof_percent_open",
  "charge_port_door_open",
] as const;

export function openings(data: Values, zh: boolean) {
  const positionsText = zh
    ? ["驾驶侧前", "驾驶侧后", "副驾侧前", "副驾侧后"]
    : ["Driver front", "Driver rear", "Passenger front", "Passenger rear"];
  const open: string[] = [];
  const closed: string[] = [];
  for (const kind of ["door", "window"] as const) {
    const group = kind === "door" ? (zh ? "车门" : "Doors") : zh ? "车窗" : "Windows";
    const suffix = kind === "door" ? (zh ? "门" : " door") : zh ? "窗" : " window";
    const parts = positions.map((p) => data[`${p}_${kind}_open`]);
    const aggregate = data[`${kind}s_open`];
    if (parts.includes("true")) {
      parts.forEach((state, i) => {
        if (state === "true") open.push(positionsText[i] + suffix);
      });
    } else if (aggregate === "true") open.push(group);
    else if (aggregate === "false" || parts.every((value) => value === "false")) closed.push(group);
  }
  for (const [key, name] of [
    ["frunk_open", zh ? "前备厢" : "Frunk"],
    ["trunk_open", zh ? "后备厢" : "Trunk"],
  ] as const) {
    if (data[key] === "true") open.push(name);
    if (data[key] === "false") closed.push(name);
  }
  const roof = Number(data.sun_roof_percent_open);
  if (
    data.sun_roof_state !== "closed" &&
    (roof > 0 || ["open", "vented", "vent"].includes(data.sun_roof_state ?? ""))
  )
    open.push((zh ? "天窗" : "Sunroof") + (roof > 0 && roof <= 100 ? " " + roof + "%" : ""));
  return { open, closed };
}

export function unattendedOpen(data: Values) {
  if (
    data.is_user_present !== "false" ||
    data.service_mode === "true" ||
    (data.state !== "online" && data.state !== "charging")
  )
    return false;
  return openings(data, false).open.length > 0;
}
