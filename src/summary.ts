import { unattended } from "./alerts.ts";
import { describeCharge } from "./charge.ts";
import { carName, focus, liveUntil, type Car, type Fleet, type Tab } from "./fleet.ts";
import { clock, percentage, units, toggle, join, type Translate } from "./format.ts";
import { travel } from "./journey.ts";
import { unattendedOpen } from "./openings.ts";
import { readings } from "./snapshot.ts";

export const wheels = ["fl", "fr", "rl", "rr"] as const;
export type Wheel = (typeof wheels)[number];

export function describe(fleet: Fleet, car: Car, t: Translate, connection: string) {
  const data = readings(car);
  const title = carName(car, data);
  const active = focus(car);
  const soc = percentage(data.battery_level);
  // Prefer a current rated range over an older estimate.
  const estimate =
    car.data.est_battery_range_km ??
    (car.data.rated_battery_range_km ? undefined : data.est_battery_range_km);
  const kilometers = units(estimate ?? data.rated_battery_range_km, "", true);
  const distance = kilometers && kilometers + " km";
  const rangeName = estimate ? t("Estimated range", "预计续航") : t("Rated range", "额定续航");
  const showingRange = !!distance && (fleet.range || soc === undefined);
  const value = showingRange ? distance : soc === undefined ? "" : soc + "%";
  const now = Date.now();
  const expires = liveUntil(car);
  const freshness =
    fleet.state !== "connected"
      ? "disconnected"
      : data.healthy === "false"
        ? "unhealthy"
        : now < expires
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
  const openingWarning =
    car.data.trunk_open === "true"
      ? t("Trunk open", "后备厢未关")
      : car.data.frunk_open === "true"
        ? t("Frunk open", "前备厢未关")
        : t("Check doors and windows", "请检查门窗");
  const warning: { tab: Tab; label: string } | undefined =
    active === "NoPower"
      ? { tab: "charge", label: t("Charging power lost", "充电电源中断") }
      : unattended(car.data)
        ? { tab: "vehicle", label: t("Unlocked", "未上锁") }
        : wheels.some(lowPressure)
          ? { tab: "tires", label: t("Tire pressure warning", "胎压警告") }
          : !cached && unattendedOpen(car.data)
            ? { tab: "vehicle", label: openingWarning }
            : undefined;
  const charge = describeCharge(data, active, car.chargeEta, now, !cached, t);
  const charging = charge.kind === "Charging";
  const done = charge.kind === "Complete";
  const scheduled = charge.kind === "scheduled";
  const climate = active === "climate";
  const mode = !cached && (active === "install" || active === "download") ? active : undefined;
  const duration = (n: number) => n + t(" min", " 分钟");
  const route = !cached && active === "navigation" ? car.route : undefined;
  const arrival = route && route.at > now ? clock(route.at) : "";
  const routeEnergy = route?.energy !== undefined ? route.energy + "%" : "";
  const routeDistance = route?.km !== undefined ? route.km + " km" : "";
  const trip = travel(car, Math.min(now, expires), t);
  const place = !cached && data.state !== "driving" ? (data.geofence ?? "") : "";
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
    if (data.service_mode === "true") return t("Service mode", "维修模式");
    if (scheduled) return charge.heading;
    if (climate) return t("Preconditioning", "正在预调温度");
    if (done) return charge.heading;
    if (charge.kind === "stopped" && data.plugged_in === "true" && !sleeping) return charge.heading;
    return join(vehicleState[data.state ?? ""] ?? "", place);
  }
  const normal = summary();
  const withSaved = (label: string) =>
    join(label, partial ? t("Includes saved readings", "含上次记录") : "");
  const status = {
    disconnected: connection,
    unhealthy: t("TeslaMate logger unavailable", "TeslaMate 记录异常"),
    last: join(t("Last known", "上次记录"), normal),
    live: withSaved(normal) || t("Waiting for more data", "等待更多数据"),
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
  const auto: Tab =
    warning?.tab ??
    (charging || done || scheduled ? "charge" : route ? "trip" : climate ? "climate" : "vehicle");
  const lockIcon =
    data.locked === "true" ? "lock-fill" : data.locked === "false" ? "lock-unlock-line" : undefined;
  const lockState = toggle(data.locked, t("Locked", "已上锁"), t("Unlocked", "未上锁"));
  const locks =
    car.previous?.locked && lockState ? t("Last known · ", "上次记录 · ") + lockState : lockState;
  const temp = units(data.inside_temp, "°C");
  const statusDetail = sleeping && data.since && !cached ? new Date(data.since).getTime() : NaN;
  const elapsed = Math.max(0, Math.floor((now - statusDetail) / 60000));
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
  const brief =
    charging && charge.timeLeft
      ? charge.timeLeft
      : route
        ? arrival || routeDistance
        : done
          ? charge.added
          : climate
            ? temp
            : locks;
  const timing = charge.finish ? t("By ", "预计 ") + charge.finish + t("", " 完成") : since;
  const chargeHeading =
    charge.port || (charge.heading === normal ? charge.connection : charge.heading);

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
    charge,
    chargeHeading,
    route,
    status,
    drivingStatus: route && !alert ? withSaved(vehicleState.driving) : status,
    trayIcon,
    auto,
    locks,
    liveLock: !cached && car.data.locked ? lockIcon : undefined,
    temp,
    timing,
    routeEnergy,
    routeDistance,
    arrival,
    trip,
    odometer,
    brief,
    lowPressure,
    tireValue,
    lastSeen: car.lastSeen,
    footer: footer && (software && !mode ? footer : t("Version ", "版本 ") + footer),
  } as const;
}
export type Vehicle = ReturnType<typeof describe>;
