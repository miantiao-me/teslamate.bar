import {
  carName,
  focus,
  recent,
  update,
  unattended,
  type Car,
  type Fleet,
  type Tab,
} from "./fleet.ts";
import { readings } from "./snapshot.ts";

export const translator = (zh: boolean) => (en: string, cn: string) => (zh ? cn : en);

export const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");
export const number = (s?: string) => (s?.trim() && Number.isFinite(+s) ? +s : undefined);
export function units(value: string | undefined, suffix: string, round = false) {
  const n = number(value);
  return n === undefined ? "" : (round ? Math.round(n) : n) + suffix;
}
export function toggle(value: string | undefined, yes: string, no: string) {
  return value === "true" ? yes : value === "false" ? no : "";
}

export const wheels = ["fl", "fr", "rl", "rr"] as const;
export type Wheel = (typeof wheels)[number];

export function describe(
  fleet: Fleet,
  car: Car,
  t: ReturnType<typeof translator>,
  connection: string,
) {
  const data = readings(car);
  const title = carName(car);
  const active = focus(car);
  const soc = number(data.battery_level);
  // Prefer a current rated range over an older estimate.
  const estimate =
    car.data.est_battery_range_km ??
    (car.data.rated_battery_range_km ? undefined : data.est_battery_range_km);
  const kilometers = units(estimate ?? data.rated_battery_range_km, "", true);
  const distance = kilometers && kilometers + " km";
  const rangeName = estimate ? t("Estimated range", "预计续航") : t("Rated range", "额定续航");
  const showingRange = !!distance && (fleet.range || soc === undefined);
  const value = showingRange ? distance : units(data.battery_level, "%");
  const freshness =
    fleet.state !== "connected"
      ? "disconnected"
      : data.healthy === "false"
        ? "unhealthy"
        : recent(car)
          ? "live"
          : "last";
  const cached = freshness !== "live";
  const partial =
    !!car.previous &&
    Object.keys(car.previous).some(
      (key) => !["display_name", "wheel_type", "exterior_color", "model", "version"].includes(key),
    );
  const sleeping = data.state === "asleep" || data.state === "offline";
  const lowPressure = (key: Wheel) => data[`tpms_soft_warning_${key}`] === "true";
  const tireValue = (key: Wheel) => units(data[`tpms_pressure_${key}`], " bar");
  const warning: { tab: Tab; label: string } | undefined =
    active === "NoPower"
      ? { tab: "charge", label: t("Charging power lost", "充电电源中断") }
      : unattended(car.data)
        ? { tab: "vehicle", label: t("Unlocked", "未上锁") }
        : wheels.some(lowPressure)
          ? { tab: "tires", label: t("Tire pressure warning", "胎压警告") }
          : undefined;
  const charging = active === "Charging";
  const done = active === "Complete";
  const climate = active === "climate";
  const mode = cached || sleeping ? undefined : update(data);
  const hours = number(data.time_to_full_charge);
  const duration = (n: number) => n + t(" min", " 分钟");
  const eta = !cached && hours !== undefined && hours > 0 ? duration(Math.ceil(hours * 60)) : "";
  const timeLeft = eta && t(eta + " left", "剩余 " + eta);
  const chargeHeading =
    active === "NoPower"
      ? t("Check power supply", "请检查充电电源")
      : charging
        ? timeLeft || t("Charging", "充电中")
        : done
          ? t("Charge complete", "充电完成")
          : data.charging_state === "Stopped"
            ? t("Charging stopped", "充电已停止")
            : toggle(
                data.plugged_in,
                t("Plugged in", "已连接充电枪"),
                t("Unplugged", "未连接充电枪"),
              );
  const route = !cached && active === "navigation" ? car.route : undefined;
  const software =
    mode === "install"
      ? t("Installing", "正在安装") + " " + units(data.install_perc, "%")
      : mode === "download"
        ? t("Downloading", "正在下载") + " " + units(data.download_perc, "%")
        : data.update_available === "true"
          ? t("Update available", "有可用更新")
          : "";
  const vehicleState: Record<string, string> = {
    asleep: t("Asleep", "休眠中"),
    online: t("Online", "在线"),
    offline: t("Offline", "车辆离线"),
    driving: t("Driving", "行驶中"),
    charging: t("Charging", "充电中"),
    suspended: t("Logging suspended", "记录已暂停"),
    updating: t("Updating", "更新中"),
  };
  function summary() {
    if (warning) return warning.label;
    if (charging) return t("Charging", "充电中");
    if (route) return route.destination + " · " + duration(route.minutes);
    if (mode) return software;
    if (climate) return t("Preconditioning", "正在预调温度");
    if (done) return chargeHeading;
    if (data.charging_state === "Stopped" && data.plugged_in === "true" && !sleeping)
      return chargeHeading;
    return vehicleState[data.state ?? ""] ?? "";
  }
  const normal = summary();
  const status = {
    disconnected: connection,
    unhealthy: t("TeslaMate logger unavailable", "TeslaMate 记录异常"),
    last: join(t("Last known", "上次记录"), normal),
    live:
      join(normal, partial ? t("Includes saved readings", "含上次记录") : "") ||
      t("Waiting for more data", "等待更多数据"),
  }[freshness];
  const alert = !!warning;
  const trayIcon = cached
    ? "cloud-off-line"
    : alert
      ? "alert-line"
      : charging
        ? "flashlight-fill"
        : sleeping
          ? "moon-line"
          : mode
            ? "download-line"
            : "car-line";
  const auto: Tab = warning?.tab ?? (charging || done ? "charge" : climate ? "climate" : "vehicle");
  const lockIcon =
    data.locked === "true" ? "lock-fill" : data.locked === "false" ? "lock-unlock-line" : undefined;
  const lockState = toggle(data.locked, t("Locked", "已上锁"), t("Unlocked", "未上锁"));
  const locks =
    car.previous?.locked && lockState ? t("Last known · ", "上次记录 · ") + lockState : lockState;
  const temp = units(data.inside_temp, "°C");
  const power = units(data.charger_power, " kW");
  const added = units(data.charge_energy_added, " kWh");
  const target = units(data.charge_limit_soc, "%");
  const limit = target && (charging ? t("Target ", "充至 ") : t("Limit ", "上限 ")) + target;
  const statusDetail = sleeping && data.since && !cached ? new Date(data.since).getTime() : NaN;
  const elapsed = Math.max(0, Math.floor((Date.now() - statusDetail) / 60000));
  const since = !Number.isFinite(elapsed)
    ? ""
    : elapsed >= 1440
      ? Math.floor(elapsed / 1440) + t(" d", " 天")
      : elapsed >= 60
        ? Math.floor(elapsed / 60) + t(" h", " 小时")
        : duration(elapsed);
  const footer =
    software && !mode
      ? join(software, data.update_version ?? "")
      : (data.version?.split(" ")[0] ?? "");
  const odometer = units(data.odometer, " km", true).replace(/\B(?=(\d{3})+\b)/g, ",");
  const brief = charging && timeLeft ? timeLeft : done ? added : climate ? temp : locks;

  return {
    data,
    title,
    soc,
    kilometers,
    distance,
    rangeName,
    showingRange,
    value,
    cached,
    alert,
    charging,
    done,
    climate,
    mode,
    timeLeft,
    chargeHeading,
    route,
    normal,
    status,
    trayIcon,
    auto,
    locks,
    lockIcon,
    liveLock: !cached && car.data.locked ? lockIcon : undefined,
    temp,
    power,
    added,
    limit,
    since,
    odometer,
    brief,
    lowPressure,
    tireValue,
    footer: footer && (software && !mode ? footer : t("Version ", "版本 ") + footer),
  } as const;
}
export type Vehicle = ReturnType<typeof describe>;
