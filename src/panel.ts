import { join } from "./format.ts";
import { describe } from "./summary.ts";
import type { Fleet } from "./fleet.ts";
import { sections } from "./sections.ts";
import { h, icon, image, row, space, type Display } from "./ui.ts";

export function panel(fleet: Fleet, display: Display, grafana?: string) {
  const { ui, info, src, cell, accent, statusColor } = display;
  const { zh, t, line, fg, muted, bg, dark } = ui;
  const { title, distance, value, timing, footer, odometer } = info;
  const { tab, tabs, details } = sections(info, ui, fleet.tab, accent);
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
              localStorage.setItem("vehicle", c.id);
              $metrix.invalidate();
            },
          };
        });
  const switchUnit = () => {
    fleet.range = !fleet.range;
    localStorage.setItem("unit", fleet.range ? "km" : "%");
    $metrix.invalidate();
  };
  const sparse = fleet.needsHelp && !value;
  const prominent = !src && !!value;
  const headerStatus = prominent && title.length + status.length <= (zh ? 17 : 32) && !timing;
  const reading = () =>
    info.showingRange
      ? h(
          "Row",
          { alignItems: "end", gap: 7 },
          line(info.kilometers, 40, fg, 600),
          h(
            "Row",
            { alignItems: "center", gap: 10, margin: [0, 0, 5, 0] },
            line("km", 20, fg, 500),
            line(info.rangeName, 13, muted),
          ),
        )
      : row(!!cell && image(cell, 30, 14), line(value, 40, fg, 600));
  const batteryLine = prominent
    ? reading()
    : row(
        !!cell && image(cell, 24, 11),
        line(value, 14, fg, 600),
        !cell && line(info.rangeName, 13, muted),
      );
  const toggleReading =
    cell && distance
      ? h(
          "ButtonBase",
          {
            tw: "self-start",
            label: t("Switch battery display", "切换电量显示"),
            onClick: switchUnit,
          },
          batteryLine,
        )
      : batteryLine;
  return h(
    "Column",
    {
      preferredWidth: 356,
      preferredHeight:
        (tabs.length > 1 ? 332 : tabs.length ? 261 : footer || odometer ? 166 : 136) +
        (src ? 152 : 0) +
        (prominent && !headerStatus ? 23 : 0) +
        (sparse ? 26 : 0),
      tw: "size-full",
      safeArea: true,
      background: bg,
      padding: 20,
      gap: headerStatus && !tab && !footer && !odometer ? 18 : 8,
    },
    h(
      "Row",
      { alignItems: "center", gap: 6 },
      !menu.length
        ? line(title, 19, fg, 600)
        : h(
            "ButtonBase",
            {
              label: title,
              tw: "flex-row gap-1 items-center min-w-0 shrink",
              popoverMenuButton: menu,
            },
            line(title, 19, fg, 600),
            icon("arrow-down-s-line", 16, muted),
          ),
      space(),
      headerStatus && line(status, 12, statusColor),
      !!grafana &&
        /^https?:\/\/[^\s@]+$/i.test(grafana) &&
        h(
          "ButtonBase",
          { label: "Grafana", tooltip: "Grafana", onClick: () => $metrix.openURL(grafana) },
          icon("line-chart-line", 18, muted),
        ),
    ),
    headerStatus
      ? toggleReading
      : h(
          "Column",
          { gap: 3 },
          !!value && toggleReading,
          row(line(status, 13, statusColor), space(), !!timing && line(timing, 12, muted)),
        ),
    sparse &&
      line(
        t("Missing readings? Try restarting TeslaMate.", "读数不全？可尝试重启 TeslaMate 服务。"),
        12,
        muted,
      ),
    !!src && h("Column", { alignItems: "center" }, image(src, 256, 154)),
    tabs.length > 1 &&
      h(
        "Row",
        { gap: 4 },
        ...tabs.map(([key, name, label]) =>
          h(
            "ButtonBase",
            {
              tw: "flex-1 flex-col items-center gap-1 py-2 rounded-lg hover:bg-surfaceHover",
              label,
              onClick: () => {
                fleet.tab = key;
                $metrix.invalidate();
              },
            },
            icon(name, 21, key === tab ? fg : muted),
            line(label, 12, key === tab ? fg : muted, key === tab ? 600 : 400),
          ),
        ),
      ),
    !!tab && h("Column", { height: 1, background: dark ? "#303234" : "#dfe1e4" }),
    !!tab &&
      h(
        "Column",
        { gap: tab === "vehicle" ? 12 : tab === "charge" ? 6 : 9, paddingY: 6 },
        ...details,
      ),
    !!(footer || odometer) && space(),
    !!(footer || odometer) &&
      row(!!footer && line(footer, 11, muted), space(), !!odometer && line(odometer, 11, muted)),
  );
}
