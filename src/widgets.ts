import { join } from "./format.ts";
import { h, image, row, space, widgetIcon, type Display } from "./ui.ts";

export function widgets({ ui, info, src, gauge, accent, statusColor }: Display, windows: boolean) {
  const { bg, surface, fg, muted, t, line } = ui;
  const { charge, title, value, status, brief, charging, showingRange, rangeName, liveLock } = info;
  const reading = (size: number) => !!value && line(value, showingRange ? size - 4 : size, fg, 600);
  const lock = !!liveLock && widgetIcon(liveLock, 15, muted);
  const meter = (width: number) =>
    (charging || info.done) &&
    info.soc !== undefined &&
    (charge.target === undefined
      ? h("Progress", { value: info.soc / 100, color: accent })
      : h("Row", {}, space(), gauge(width), space()));
  const heading = (size: number) =>
    h(
      "Row",
      { alignItems: "center", gap: 5 },
      h("Row", {}, line(title, size, fg, 600), space()),
      lock,
    );

  const small = h(
    "Column",
    { padding: 10, background: bg, gap: 1 },
    heading(13),
    space(),
    row(
      reading(23),
      space(),
      charging && !!charge.power && line(charge.power, 12, statusColor, 500),
    ),
    src
      ? h("Column", { alignItems: "end" }, image(src, 108, 62))
      : showingRange && line(rangeName, 12, muted),
    space(),
    line(status, 12, statusColor, 500),
    h("Column", { height: 14 }, meter(130)),
  );

  const caption =
    info.routeDistance ||
    (charging && charge.limit ? charge.limit : showingRange ? rangeName : info.distance);
  const medium = h(
    "Column",
    { padding: windows ? 10 : 12, background: bg, gap: 3 },
    row(
      h("Row", {}, line(title, 15, fg, 600), space()),
      !!info.temp && info.temp !== brief && line(info.temp, 13, muted),
    ),
    space(),
    row(
      h(
        "Column",
        { gap: 3 },
        reading(windows ? 26 : 30),
        !!caption && line(caption, 12, muted),
        meter(116),
      ),
      space(),
      !!src && image(src, windows ? 128 : 148, windows ? 76 : 86),
    ),
    space(),
    row(
      h("Row", {}, line(status, 13, statusColor, 500), space()),
      !!brief && brief !== status && line(brief, 12, muted),
    ),
  );

  const metrics: [string, string][] = charging
    ? [
        [t("Power", "功率"), charge.power],
        [t("Voltage", "电压"), charge.voltage],
        [t("Added", "已充入"), charge.added],
        [t("Interior", "车内温度"), info.temp],
      ]
    : [
        [t("Remaining", "剩余路程"), info.routeDistance],
        [t("Battery at arrival", "预计到达电量"), info.routeEnergy],
        [t("While parked", "停车期间"), info.trip.parked?.changed ? info.trip.parked.change : ""],
        [t("Interior", "车内温度"), info.temp],
        [rangeName, showingRange ? "" : info.distance],
        [t("Odometer", "总里程"), info.odometer],
      ];
  const visible = metrics.filter(([, content]) => content).slice(0, 3);
  const detail = charging
    ? join(charge.finish, charge.timeLeft)
    : brief !== info.locks && brief !== info.temp
      ? brief
      : "";
  const large = h(
    "Column",
    { padding: 16, background: bg, gap: 6 },
    heading(17),
    space(),
    row(
      h(
        "Column",
        { gap: 4 },
        reading(35),
        showingRange && line(rangeName, 12, muted),
        !!((charging || info.done) && charge.limit) && line(charge.limit, 12, muted),
      ),
      space(),
      !!src && image(src, 184, 110),
    ),
    space(),
    h(
      "Column",
      { height: 122, gap: 5 },
      row(
        h("Row", {}, line(status, 14, statusColor, 600), space()),
        !!detail && detail !== status && line(detail, 12, muted),
      ),
      h("Column", { height: 14 }, meter(292)),
      space(),
      !!visible.length &&
        h(
          "Grid",
          { columns: visible.length, gap: 7, padding: 12, background: surface, radius: 12 },
          ...visible.map(([label, content]) =>
            h(
              "Column",
              { gap: 4 },
              line(label, 11, muted),
              line(content, content.length > 8 ? 14 : 16, fg, 600),
            ),
          ),
        ),
    ),
  );
  return windows ? { small: medium, medium: small, large } : { small, medium, large };
}
