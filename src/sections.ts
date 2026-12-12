import { chargeBar } from "./art.ts";
import type { Tab } from "./fleet.ts";
import { openings } from "./openings.ts";
import { join, numeric, toggle, units } from "./format.ts";
import { wheels, type Vehicle, type Wheel } from "./summary.ts";
import { h, icon, image, row, space, type Theme } from "./ui.ts";

export function sections(info: Vehicle, ui: Theme, selected: Tab | undefined, accent: string) {
  const { zh, t, line, pair, fg, muted, orange } = ui;
  const { data, locks, charging, limit, soc, lowPressure, tireValue } = info;
  const sentry = toggle(data.sentry_mode, t("On", "开启"), t("Off", "关闭"));
  const climateState = toggle(data.is_climate_on, t("On", "开启"), t("Off", "关闭"));
  const outside = units(data.outside_temp, "°C");
  const { open: opened, closed } = openings(data, zh);
  const { trip, route } = info;
  const port =
    data.charge_port_door_open === "true" && data.plugged_in === "false"
      ? t("Charge port open", "充电口已打开")
      : "";
  const tabs: [Tab, Parameters<typeof icon>[0], string][] = [];
  if (locks || sentry || opened.length || closed.length)
    tabs.push(["vehicle", info.lockIcon ?? "car-line", t("Vehicle", "车辆")]);
  if (info.chargeHeading || limit || info.added || port || info.usableLevel)
    tabs.push(["charge", "flashlight-fill", t("Charging", "充电")]);
  if (climateState || info.temp || outside || info.climate)
    tabs.push(["climate", "fan", t("Climate", "空调")]);
  if (wheels.some((key) => lowPressure(key) || tireValue(key)))
    tabs.push(["tires", "tire", t("Tires", "胎压")]);
  if (route || trip.driving || trip.parked || trip.last)
    tabs.push(["trip", "navigation", t("Trips", "行程")]);
  const tab = [selected, info.auto].find((k) => tabs.some(([key]) => key === k)) ?? tabs[0]?.[0];
  function details() {
    if (!tab) return [];
    if (tab === "trip") {
      if (route)
        return [
          row(
            line(route.destination, 15, fg, 600),
            space(),
            !!info.arrival &&
              line(t("Arrive ", "预计 ") + info.arrival + t("", " 到达"), 13, fg, 500),
          ),
          pair(
            t("Remaining", "剩余路程"),
            join(info.routeDistance, route.minutes + t(" min", " 分钟")),
          ),
          pair(t("Battery at arrival", "预计到达电量"), info.routeEnergy),
          !!route.delay && pair(t("Traffic delay", "拥堵延误"), route.delay + t(" min", " 分钟")),
        ];
      const { driving, parked, last } = trip;
      return [
        !!driving && line(t("This drive", "本次行程"), 13, muted),
        !!driving && line(driving, 15, fg, 600),
        !!parked && pair(t("Parked", "停车记录"), join(parked.duration, parked.change)),
        !!last &&
          row(
            line(t("Last recorded drive", "上次记录的行程"), 13, muted),
            space(),
            line(last.time, 13, muted),
          ),
        !!last && line(last.text, 15, fg, 600),
      ];
    }
    if (tab === "charge") {
      const heading =
        port ||
        (info.chargeHeading === info.normal
          ? toggle(data.plugged_in, t("Plugged in", "已连接充电枪"), t("Unplugged", "未连接充电枪"))
          : info.chargeHeading);
      return [
        !!(heading || limit) &&
          row(
            !!heading && line(heading, 15, fg, 600),
            space(),
            !!limit && line(limit, 13, fg, 500),
          ),
        soc !== undefined &&
          image(chargeBar(soc, numeric(data.charge_limit_soc), accent, fg), 316, 12),
        charging
          ? pair(t("Power", "充电功率"), info.supply)
          : !info.showingRange && pair(info.rangeName, info.distance),
        charging && (info.request || info.maxCurrent)
          ? pair(
              info.request && info.maxCurrent
                ? t("Requested / maximum", "请求 / 最大电流")
                : info.request
                  ? t("Requested current", "请求电流")
                  : t("Max current", "最大电流"),
              [info.request, info.maxCurrent].filter(Boolean).join(" / "),
            )
          : pair(t("Usable battery", "可用电量"), info.usableLevel),
        pair(
          charging || info.done ? t("Energy added", "充入电量") : t("Last charge", "上次充电"),
          info.added,
        ),
      ];
    }
    if (tab === "vehicle") {
      const names = (items: string[]) => items.join(zh ? "、" : ", ");
      const showLock = locks && (info.status !== locks || !(opened.length || closed.length));
      const openText = opened.length ? names(opened) + t(" open", "未关闭") : "";
      const closedText =
        closed.length === 4
          ? t("Doors, windows, frunk and trunk closed", "车门、车窗及前后备厢均已关闭")
          : closed.length
            ? names(closed) + t(" closed", "已关闭")
            : "";
      return [
        !!(locks || openText || closedText) &&
          row(
            icon("car-line", 20, muted),
            h(
              "Column",
              { gap: 4 },
              line(showLock ? locks : t("Vehicle status", "车辆状态"), 15, fg, 600),
              !!openText && line(openText, 12, info.cached ? muted : orange, 500, 2),
              !!closedText && opened.length < 3 && line(closedText, 12, muted),
            ),
          ),
        !!sentry &&
          row(
            icon("sentry", 19, muted),
            line(t("Sentry Mode", "哨兵模式"), 15, fg, 600),
            space(),
            line(sentry, 13, muted, 500),
          ),
      ];
    }
    if (tab === "climate")
      return [
        !!climateState && line(join(t("Climate", "空调"), climateState), 15, fg, 600),
        pair(t("Interior", "车内温度"), info.temp),
        pair(t("Exterior", "车外温度"), outside),
      ];
    const tire = (key: Wheel) => {
      const reading = tireValue(key) || (lowPressure(key) ? t("Low", "偏低") : "");
      return reading
        ? line(reading, 14, lowPressure(key) ? orange : fg, 500)
        : h("Column", { height: 18 });
    };
    const side = (pos: "l" | "r") => h("Column", { gap: 34 }, tire(`f${pos}`), tire(`r${pos}`));
    const axles = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="200" viewBox="0 0 100 200" fill="${muted}"><path d="M50 45V155M15 45H85M15 155H85M35 24L50 9L65 24" stroke="${muted}" stroke-width="5" fill="none"/><rect x="5" y="23" width="22" height="44" rx="6"/><rect x="73" y="23" width="22" height="44" rx="6"/><rect x="5" y="133" width="22" height="44" rx="6"/><rect x="73" y="133" width="22" height="44" rx="6"/></svg>`;
    return [
      row(
        space(),
        side("l"),
        space(),
        image("data:image/svg+xml," + encodeURIComponent(axles), 52, 104),
        space(),
        side("r"),
        space(),
      ),
    ];
  }
  return { tabs, tab, details: details() };
}
