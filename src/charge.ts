import type { Car, Values, focus } from "./fleet.ts";
import { clock, join, percentage, toggle, units, type Translate } from "./format.ts";

export function describeCharge(
  data: Values,
  active: ReturnType<typeof focus>,
  estimate: Car["chargeEta"],
  now: number,
  live: boolean,
  t: Translate,
) {
  const charging = active === "Charging";
  const target = percentage(data.charge_limit_soc);
  const level = percentage(data.battery_level);
  // MQTT can deliver a new charge target before the previous ETA is cleared.
  const aboveTarget = level !== undefined && level >= (target ?? 100);
  const eta =
    charging && live && !aboveTarget && estimate && estimate.at > now ? estimate : undefined;
  const minutes = eta ? Math.ceil((eta.at - now) / 60000) : 0;
  const timeLeft = minutes ? t(minutes + " min left", "剩余 " + minutes + " 分钟") : "";
  const connection = toggle(
    data.plugged_in,
    t("Plugged in", "已连接充电枪"),
    t("Unplugged", "未连接充电枪"),
  );
  const portOpen = data.charge_port_door_open === "true" && data.plugged_in === "false";
  function phase() {
    if (charging)
      return { kind: "Charging", heading: timeLeft || t("Charging", "充电中") } as const;
    if (active === "Complete")
      return { kind: active, heading: t("Charge complete", "充电完成") } as const;
    if (active === "NoPower")
      return { kind: active, heading: t("Check power supply", "请检查充电电源") } as const;
    if (live && data.plugged_in === "true" && data.scheduled_charging_start_time) {
      const start = Date.parse(data.scheduled_charging_start_time);
      if (start > now)
        return {
          kind: "scheduled",
          heading: t("Scheduled for ", "预约充电 ") + clock(start),
        } as const;
    }
    if (data.charging_state === "Stopped")
      return { kind: "stopped", heading: t("Charging stopped", "充电已停止") } as const;
    return { kind: "idle", heading: connection } as const;
  }
  const limit = target === undefined ? "" : target + "%";
  const power = units(data.charger_power, " kW");
  const phases = data.charger_phases;
  const request = units(data.charge_current_request, " A");
  const maximum = units(data.charge_current_request_max, " A");
  const usable = percentage(data.usable_battery_level);
  const usableLevel =
    usable !== undefined && usable !== percentage(data.battery_level) ? usable + "%" : "";
  const showCurrent = charging && (request || maximum);

  return {
    ...phase(),
    connection,
    port: portOpen ? t("Charge port open", "充电口已打开") : "",
    timeLeft,
    finish: eta ? clock(eta.at) : "",
    target,
    limit:
      limit && (charging && !aboveTarget ? t("Target ", "充至 ") : t("Limit ", "上限 ")) + limit,
    power,
    added: units(data.charge_energy_added, " kWh"),
    voltage: units(data.charger_voltage, " V"),
    current: join(
      units(data.charger_actual_current, " A"),
      phases && ["1", "2", "3"].includes(phases) ? phases + t("-phase", " 相") : "",
    ),
    detailLabel: !showCurrent
      ? t("Usable battery", "可用电量")
      : request && maximum
        ? t("Requested / maximum", "请求 / 最大电流")
        : request
          ? t("Requested current", "请求电流")
          : t("Max current", "最大电流"),
    detail: showCurrent ? [request, maximum].filter(Boolean).join(" / ") : usableLevel,
  };
}
