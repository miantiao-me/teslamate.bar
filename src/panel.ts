import { contours } from "./art.ts";
import type { Fleet } from "./fleet.ts";
import { join } from "./format.ts";
import { sections } from "./sections.ts";
import { describe } from "./summary.ts";
import { h, icon, row, space, type Display } from "./ui.ts";

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Local preferences are optional when storage is unavailable. */
  }
}

export function safeGrafanaUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed || !/^https?:\/\/[^/\s]/i.test(trimmed)) return undefined;
  try {
    const url = new URL(trimmed);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return undefined;
    }
    return url.href;
  } catch {
    return undefined;
  }
}

export function panel(fleet: Fleet, display: Display, grafana?: string) {
  const { ui, info, src, gauge, statusColor } = display;
  const { t, line, fg, muted, bg, surface, dark, green } = ui;
  const grafanaUrl = safeGrafanaUrl(grafana);
  const { title, distance, value, timing, footer, odometer, charge, soc } = info;
  const { tab, tabs, details } = sections(info, ui, fleet.tab);
  const status = tab === "trip" ? info.drivingStatus : info.status;
  const menu =
    fleet.cars.size < 2
      ? []
      : Array.from(fleet.cars.values(), (c) => {
          const item = c === fleet.car ? info : describe(fleet, c, t, t("Offline", "离线"));
          return {
            label: join(item.title, item.value, item.status),
            checked: c === fleet.car,
            onClick: () => {
              fleet.selected = c.id;
              fleet.tab = undefined;
              writeStorage("vehicle", c.id);
              $metrix.invalidate();
            },
          };
        });
  const switchUnit = () => {
    fleet.range = !fleet.range;
    writeStorage("unit", fleet.range ? "km" : "%");
    $metrix.invalidate();
  };
  const sparse = fleet.needsHelp && !value;
  const showCharge = tab === "charge" || info.charging || info.done;
  const gaugeLabel = showCharge ? join(info.chargeHeading, timing) : timing;
  const limit = showCharge && charge.limit;
  const meter = showCharge && soc !== undefined;
  const lock = tab !== "vehicle" && info.locks !== status && info.liveLock;
  const reading = info.showingRange
    ? h(
        "Row",
        { alignItems: "end", gap: 5 },
        line(info.kilometers, 38, fg, 600),
        h("Column", { paddingBottom: 4 }, line("km", 20, fg, 500)),
      )
    : line(value, 44, fg, 600);
  const toggleReading =
    soc !== undefined && distance
      ? h(
          "ButtonBase",
          {
            tw: "self-start rounded-md cursor-pointer hover:bg-text/10 active:bg-text/15 focus-visible:bg-text/15",
            focusRingColor: green,
            label: t("Switch battery display", "切换电量显示"),
            tooltip: t("Switch battery display", "切换电量显示"),
            onClick: switchUnit,
          },
          reading,
        )
      : reading;

  const heroHeight = src ? 218 : value ? 100 : 36;
  const hasDetails = details.some(Boolean);
  const hasTabs = tabs.length > 1;
  const inlineMileage = hasTabs && tabs.length <= 3 && !!odometer;
  const hasFooter = !!footer || (!!odometer && !inlineMileage);
  const detailHeight = tabs.some(([key]) => key === "trip" || key === "tires")
    ? 136
    : tabs.some(([key]) => key === "vehicle") ||
        (info.charging && (charge.current || charge.detail))
      ? 120
      : 100;
  return h(
    "Themed",
    {
      theme: dark ? "vantablack" : "white",
      preferredWidth: 380,
      preferredHeight:
        70 +
        heroHeight +
        (gaugeLabel || limit ? 30 : 0) +
        (meter ? 24 : 0) +
        (hasTabs ? 42 : 0) +
        (hasDetails ? detailHeight + 10 : 0) +
        (hasFooter ? 26 : 0) +
        (sparse ? 28 : 0),
      tw: "size-full",

      background: bg,
    },
    h(
      "Column",
      { safeArea: true, tw: "size-full", padding: 16, gap: 10 },
      h(
        "Row",
        { alignItems: "center", gap: 6, height: 28 },
        !menu.length
          ? h("Column", { tw: "flex-1 min-w-0" }, line(title, 19, fg, 600))
          : h(
              "ButtonBase",
              {
                label: title,
                focusRingColor: green,
                tw: "flex-row gap-1 items-center min-w-0 shrink cursor-pointer hover:bg-text/10 active:bg-text/15 rounded-md focus-visible:bg-text/15",
                popoverMenuButton: menu,
              },
              line(title, 19, fg, 600),
              icon("arrow-down-s-line", 16, muted),
            ),
        !!menu.length && space(),
        !!lock && row(icon(lock, 14, muted), line(info.locks, 12, muted)),
        !!grafanaUrl &&
          h(
            "ButtonBase",
            {
              width: 28,
              height: 28,
              center: true,
              radius: 7,
              focusRingColor: green,
              tw: "cursor-pointer hover:bg-text/10 active:bg-text/15 focus-visible:bg-text/15",
              label: "Grafana",
              tooltip: t("Open Grafana", "打开 Grafana"),
              onClick: () => $metrix.openURL(grafanaUrl),
            },
            icon("line-chart-line", 18, muted),
          ),
      ),
      h(
        "Column",
        { height: heroHeight, tw: "relative justify-center items-start shrink-0" },
        !!src &&
          h("Image", {
            svg: contours(muted),
            width: 348,
            height: 218,
            tw: "absolute left-0 top-0",
          }),
        !!src && h("Image", { src, width: 270, height: 162, tw: "absolute right-0 bottom-0" }),
        h(
          "Column",
          { tw: src ? "absolute left-0 top-2 items-start max-w-[158px]" : "items-start", gap: 2 },
          !!value && toggleReading,
          info.showingRange && line(info.rangeName, 12, muted),
          row(icon(info.trayIcon, 15, statusColor), line(status, 13, statusColor, 500, 2)),
        ),
      ),
      sparse &&
        line(
          t("Missing readings? Try restarting TeslaMate.", "读数不全？可尝试重启 TeslaMate 服务。"),
          12,
          muted,
        ),
      !!(gaugeLabel || limit) &&
        row(
          !!gaugeLabel && line(gaugeLabel, 13, fg, 600),
          space(),
          !!limit && line(limit, 12, muted, 500),
        ),
      meter && gauge(348),
      hasTabs &&
        h(
          "Row",
          { gap: 3, height: 32, alignItems: "center" },
          ...tabs.map(([key, label]) =>
            h(
              "ButtonBase",
              {
                focusRingColor: green,
                tw: `items-center justify-center px-2 h-8 rounded-md cursor-pointer focus-visible:bg-text/15 ${key === tab ? "bg-text/10" : "hover:bg-text/5 active:bg-text/15"}`,
                label,
                onClick: () => {
                  fleet.tab = key;
                  $metrix.invalidate();
                },
              },
              line(label, 12, key === tab ? fg : muted, key === tab ? 600 : 500),
            ),
          ),
          inlineMileage && space(),
          inlineMileage && line(odometer, 11, muted),
        ),
      hasDetails &&
        h(
          "Column",
          { background: surface, radius: 12, padding: 14, gap: 8, tw: "flex-1 justify-center" },
          ...details,
        ),
      hasFooter &&
        row(
          !!footer && line(footer, 11, muted),
          space(),
          !!odometer && !inlineMileage && line(odometer, 11, muted),
        ),
    ),
  );
}
