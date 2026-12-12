import type { Values } from "./fleet.ts";

const positions = ["driver_front", "driver_rear", "passenger_front", "passenger_rear"] as const;
const groups = {
  doors_open: positions.map((p) => `${p}_door_open` as const),
  windows_open: positions.map((p) => `${p}_window_open` as const),
};
const individual = [...groups.doors_open, ...groups.windows_open] as const;
export const openingFields = [...individual, "sun_roof_state", "sun_roof_percent_open"] as const;
const sensors = [...individual, "frunk_open", "trunk_open", "doors_open", "windows_open"] as const;
const openingTopics = new Set<string>([...sensors, "sun_roof_state", "sun_roof_percent_open"]);
export const isOpeningField = (key: string) => openingTopics.has(key);

export function groupReading(data: Values, key: keyof typeof groups) {
  const parts = groups[key];
  if (parts.some((field) => data[field] === "true")) return "true";
  if (parts.every((field) => data[field] === "false")) return "false";
}

function roofOpen(data: Values) {
  return (
    data.sun_roof_state !== "closed" &&
    (Number(data.sun_roof_percent_open) > 0 ||
      ["open", "vented", "vent"].includes(data.sun_roof_state ?? ""))
  );
}

export function openings(data: Values, zh: boolean) {
  const positionsText = zh
    ? ["驾驶侧前", "驾驶侧后", "副驾侧前", "副驾侧后"]
    : ["Driver front", "Driver rear", "Passenger front", "Passenger rear"];
  const open: string[] = [];
  const closed: string[] = [];
  for (const key of ["doors_open", "windows_open"] as const) {
    const group = key === "doors_open" ? (zh ? "车门" : "Doors") : zh ? "车窗" : "Windows";
    const suffix = key === "doors_open" ? (zh ? "门" : " door") : zh ? "窗" : " window";
    const reading = groupReading(data, key);
    if (reading === "true") {
      groups[key].forEach((field, i) => {
        if (data[field] === "true") open.push(positionsText[i] + suffix);
      });
    } else if (data[key] === "true") open.push(group);
    else if (data[key] === "false" || reading === "false") closed.push(group);
  }
  for (const [key, name] of [
    ["frunk_open", zh ? "前备厢" : "Frunk"],
    ["trunk_open", zh ? "后备厢" : "Trunk"],
  ] as const) {
    if (data[key] === "true") open.push(name);
    if (data[key] === "false") closed.push(name);
  }
  const roof = Number(data.sun_roof_percent_open);
  if (roofOpen(data))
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
  return roofOpen(data) || sensors.some((key) => data[key] === "true");
}
