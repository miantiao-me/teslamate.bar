import type { Fleet } from "./fleet.ts";
import { join, numeric, units } from "./format.ts";
import { panel } from "./panel.ts";
import { describe } from "./summary.ts";
import { h, icon, row, space, text, theme, display, widgetText } from "./ui.ts";
import { widgets } from "./widgets.ts";

export function view(fleet: Fleet, zh: boolean, dark: boolean, grafana?: string, windows = false) {
  const ui = theme(zh, dark);
  const { t, bg, line, muted } = ui;
  const linux = typeof $metrix !== "undefined" && $metrix.platform === "linux";
  const state = {
    setup: t("Connect to TeslaMate", "连接 TeslaMate"),
    invalid: t("Check broker address, username and namespace", "检查服务器地址、用户名和命名空间"),
    connecting: t("Connecting to MQTT…", "正在连接 MQTT…"),
    connected: t("Waiting for vehicle data", "等待车辆数据"),
    denied: t("MQTT access denied", "MQTT 访问被拒绝"),
    disconnected: t("MQTT offline · Retrying", "MQTT 已断开 · 正在重试"),
  }[fleet.state];
  const car = fleet.car;
  if (!car) {
    const settings = t("MQTT settings", "MQTT 设置");
    const issue =
      fleet.state === "invalid" || fleet.state === "denied" || fleet.state === "disconnected";
    const empty = h(
      "Column",
      { gap: 6, padding: 14, background: bg },
      widgetText("TeslaMate", 14, ui.fg, 600),
      space(),
      widgetText(
        fleet.state === "setup" ? t("Not connected", "尚未连接") : state,
        14,
        issue ? ui.orange : ui.fg,
        600,
        3,
      ),
      fleet.state === "setup" &&
        widgetText(
          t("Add an MQTT broker in settings.", "在看板设置中填写 MQTT 服务器地址。"),
          12,
          muted,
          400,
          3,
        ),
      space(),
    );
    const emptyNotch = {
      minimal: icon("car-line", 16, "#ffffff"),
      compact: { leading: icon("car-line", 16, "#ffffff"), trailing: h("Spacer") },
      expanded: h(
        "Column",
        { padding: 16 },
        text(
          fleet.state === "setup"
            ? t("Add an MQTT broker in settings.", "在看板设置中填写 MQTT 服务器地址。")
            : state,
          14,
          "#f2f7f5",
          500,
          2,
        ),
      ),
    };
    return {
      tray: { icon: "ri:car-line", tooltip: state },
      panel: h(
        "Themed",
        {
          theme: dark ? "vantablack" : "white",
          preferredWidth: 380,
          preferredHeight: fleet.needsHelp ? 224 : 192,

          background: bg,
          tw: "size-full",
        },
        h(
          "Column",
          {
            safeArea: true,
            tw: "size-full justify-center",
            padding: 24,
            gap: 16,
            alignItems: "center",
          },
          icon(issue ? "cloud-off-line" : "car-line", 34, issue ? ui.orange : muted),
          line(state, 14, ui.fg, 500, 2),
          fleet.needsHelp &&
            line(
              t("Check your namespace and read access.", "请检查命名空间和订阅权限。"),
              12,
              muted,
            ),
          h(
            "ButtonBase",
            {
              label: settings,
              height: 34,
              paddingX: 14,
              radius: 8,
              gap: 7,
              background: ui.surface,
              borderWidth: 1,
              borderColor: "transparent",
              cursor: "pointer",
              hover: { background: dark ? "#283e35" : "#d9eae1" },
              pressed: { background: dark ? "#304a40" : "#cde1d6" },
              focusRingColor: ui.green,
              focusVisible: { borderColor: ui.green },
              onClick: () => $metrix.settings.open({ section: "inputs" }),
            },
            h("Icon", { name: "ri:settings-3-line", width: 16, height: 16, textColor: ui.green }),
            line(settings, 13, ui.green, 600),
          ),
        ),
      ),
      widget: { small: empty, medium: empty, large: empty },
      ...(linux ? {} : { notch: emptyNotch }),
    };
  }
  const info = describe(fleet, car, t, state);
  const model = display(info, ui);
  const { charge, data, cached, alert, charging, climate, route, mode, trayIcon, brief, status } =
    info;
  const label = route ? info.routeDistance : charging ? charge.limit : info.temp;
  const secondary = route
    ? join(info.arrival, info.routeEnergy && t("Arrive at ", "到达 ") + info.routeEnergy)
    : charging
      ? join(charge.power, charge.finish)
      : climate
        ? units(data.outside_temp, "°C")
        : brief;
  const notchColor = cached
    ? "#c1c4c9"
    : alert
      ? "#ffaf68"
      : charging || info.done
        ? "#33cc99"
        : "#ffffff";
  const leading = icon(
    cached || alert || charging ? trayIcon : route ? "navigation" : climate ? "fan" : trayIcon,
    16,
    notchColor,
  );
  const amount = info.soc === undefined ? info.distance : info.soc + "%";
  const progress = mode && numeric(mode === "install" ? data.install_perc : data.download_perc);
  const meter = charging ? info.soc : progress;
  const compact =
    cached || alert || charging
      ? amount
      : route && route.minutes < 1000
        ? route.minutes + "m"
        : climate
          ? units(data.inside_temp, "°", true)
          : progress !== undefined
            ? Math.round(progress) + "%"
            : amount;
  const notch = {
    compact: {
      leading,
      trailing: compact ? text(compact.replace(" km", ""), 12, "#ffffff", 600) : h("Spacer"),
    },
    minimal: leading,
    expanded: h(
      "Column",
      { padding: 16, gap: 10, preferredWidth: 336 },
      row(
        text(info.title, 16, "#ffffff", 600),
        space(),
        text(!cached && !alert && charging && charge.timeLeft ? brief : status, 13, notchColor),
      ),
      !!(amount || label || secondary) &&
        row(text(join(amount, label), 12, "#babdc3"), space(), text(secondary, 12, "#babdc3")),
      meter !== undefined &&
        h("Progress", {
          value: meter / 100,
          height: 4,
          radius: 2,
          fillWidth: true,
          background: "#ffffff29",
          textColor: notchColor,
          label: status,
        }),
    ),
    ...(!cached && car.activity && car.activity.expiresAt > Date.now()
      ? { activity: { id: car.activity.id, expiresAt: car.activity.expiresAt } }
      : {}),
  };
  return {
    panel: panel(fleet, model, grafana),
    tray: {
      icon: "ri:" + trayIcon,
      title: info.value,
      tooltip: join(
        info.title,
        status,
        brief,
        charge.finish,
        info.routeDistance && info.arrival ? info.routeDistance : "",
      ),
    },
    ...(linux ? {} : { notch }),
    widget: widgets(model, windows),
  };
}
