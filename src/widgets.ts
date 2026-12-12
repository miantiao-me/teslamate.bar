import { join } from "./format.ts";
import { h, image, row, space, widgetIcon, type Display } from "./ui.ts";

export function widgets({ ui, info, src, cell, accent, statusColor }: Display) {
  const { bg, fg, muted, t, line } = ui;
  const { title, value, status, brief, charging, showingRange, rangeName } = info;
  const level = (size: number) => row(!!cell && image(cell, 24, 11), line(value, size, fg, 600));
  const reading = (size: number) =>
    !!value &&
    h("Column", { gap: 3 }, line(value, size, fg, 600), showingRange && line(rangeName, 12, muted));
  const statusRow = row(
    line(status, 13, statusColor, 500),
    space(),
    !!brief && brief !== status && line(brief, 12, muted),
  );

  const lock = info.liveLock;
  const small = h(
    "Column",
    { padding: 12, background: bg, gap: 3 },
    row(
      src && value ? level(17) : line(title, 14, fg, 600),
      space(),
      !!lock && widgetIcon(lock, 15, muted),
    ),
    space(),
    src ? h("Column", { alignItems: "center" }, image(src, 126, 76)) : reading(24),
    space(),
    line(status, 12, statusColor, 500),
  );

  const caption =
    info.routeDistance ||
    (showingRange ? rangeName : charging && info.limit ? info.limit : info.distance);
  const medium = h(
    "Column",
    { padding: 14, background: bg, gap: 3 },
    row(
      line(title, 16, fg, 600),
      space(),
      !!info.temp && info.temp !== brief && line(info.temp, 13, muted),
    ),
    space(),
    row(
      !!value &&
        h("Column", { gap: 4, height: 50 }, level(23), !!caption && line(caption, 12, muted)),
      space(),
      !!src && image(src, 148, 86),
    ),
    space(),
    statusRow,
  );

  const metric = (label: string, content: string, alignItems: "start" | "end") =>
    !!content &&
    h("Column", { gap: 3, alignItems }, line(label, 12, muted), line(content, 16, fg, 600));
  const left =
    info.route && info.routeDistance
      ? metric(t("Remaining", "剩余路程"), info.routeDistance, "start")
      : info.trip.parked && info.trip.parked.change !== "0%"
        ? metric(t("While parked", "停车期间"), info.trip.parked.change, "start")
        : charging
          ? metric(info.limit || t("Power", "充电功率"), info.power, "start")
          : metric(t("Interior", "车内温度"), info.temp, "start");
  const right = info.routeEnergy
    ? metric(t("Battery at arrival", "预计到达电量"), info.routeEnergy, "end")
    : charging
      ? metric(t("Vehicle", "车辆"), join(info.locks, info.temp), "end")
      : !showingRange && info.distance
        ? metric(rangeName, info.distance, "end")
        : metric(t("Odometer", "总里程"), info.odometer, "end");
  const progress =
    charging && info.soc !== undefined && h("Progress", { value: info.soc / 100, color: accent });
  // A fixed footer keeps the car still when the progress bar or a metric appears.
  const large = h(
    "Column",
    { padding: 16, background: bg, gap: 6 },
    row(line(title, 18, fg, 600), space(), !!src && !!value && level(16)),
    space(),
    src ? h("Column", { alignItems: "center" }, image(src, 250, 148)) : reading(40),
    space(),
    h(
      "Column",
      { height: 88, gap: 7 },
      info.finish
        ? row(
            line(status, 13, statusColor, 500),
            space(),
            line(join(info.finish, brief), 12, muted),
          )
        : statusRow,
      progress,
      space(),
      !!(left || right) && row(left, space(), right),
    ),
  );
  return { small, medium, large };
}
