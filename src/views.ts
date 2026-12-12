import type { Fleet } from "./fleet.ts";
import { panel } from "./panel.ts";
import { describe } from "./summary.ts";
import { join, numeric, units } from "./format.ts";
import { h, icon, row, space, text, theme, display } from "./ui.ts";
import { widgets } from "./widgets.ts";

export function view(fleet: Fleet, zh: boolean, dark: boolean, grafana?: string) {
  const ui = theme(zh, dark);
  const { t, bg, line, muted } = ui;
  const state = {
    setup: t("Connect to TeslaMate", "连接 TeslaMate"),
    invalid: t("Check broker address, username and namespace", "检查服务器地址、用户名和命名空间"),
    connecting: t("Connecting to MQTT…", "正在连接 MQTT…"),
    connected: t("Waiting for vehicle data", "等待车辆数据"),
    denied: t("MQTT access denied", "MQTT 访问被拒绝"),
    disconnected: t("MQTT offline · Retrying", "MQTT 已断开 · 正在重试"),
  }[fleet.state];
  const car = fleet.car;
  const settings = () => $metrix.settings.open({ section: "inputs" });
  if (!car) {
    const msg = text(state, 13, "secondary");
    const empty = h(
      "Column",
      { alignItems: "center", gap: 10, padding: 14 },
      text("TeslaMate", 16, "primary", 600),
      msg,
    );
    return {
      tray: { icon: "ri:car-line", tooltip: state },
      panel: h(
        "Column",
        { preferredWidth: 340, padding: 24, gap: 16, alignItems: "center", background: bg },
        icon("car-line", 34, muted),
        line(state, 14),
        fleet.needsHelp &&
          line(t("Check your namespace and read access.", "请检查命名空间和订阅权限。"), 12, muted),
        h("Button", { text: t("MQTT settings", "MQTT 设置"), onClick: settings }),
      ),
      widget: { small: empty, medium: empty, large: empty },
      notch: {
        minimal: icon("car-line", 16, "#ffffff"),
        compact: { leading: icon("car-line", 16, "#ffffff"), trailing: h("Spacer") },
        expanded: h("Column", { padding: 16 }, text(state, 14, "#ffffff")),
      },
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
        ? "#3acf7b"
        : "#ffffff";
  const leading = icon(
    cached || alert || charging ? trayIcon : route ? "navigation" : climate ? "fan" : trayIcon,
    16,
    notchColor,
  );
  const amount = units(data.battery_level, "%") || info.distance;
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
      meter !== undefined && h("Progress", { value: meter / 100, textColor: notchColor }),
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
    notch,
    widget: widgets(model),
  };
}
