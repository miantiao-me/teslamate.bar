[English](README.md) | 简体中文

# TeslaMate for Metrix.Bar

在桌面查看车辆电量、充电剩余时间和车况。点击车名切换车辆，点击电量切换百分比和续航公里数。

|                                                                                                                  面板                                                                                                                  |                                                                                                                   大号小组件                                                                                                                    |                    刘海屏                     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/zh-panel-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/zh-panel-light.webp" /><img alt="面板" src="docs/zh-panel-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/zh-widget-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/zh-widget-light.webp" /><img alt="大号小组件" src="docs/zh-widget-light.webp" /></picture> | <img alt="刘海屏" src="docs/zh-notch.webp" /> |

|                                                                                                                              中号小组件                                                                                                                              |                                                                                                                            小号小组件                                                                                                                             |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/zh-widget-medium-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/zh-widget-medium-light.webp" /><img alt="中号小组件" src="docs/zh-widget-medium-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/zh-widget-small-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/zh-widget-small-light.webp" /><img alt="小号小组件" src="docs/zh-widget-small-light.webp" /></picture> |

## 连接 TeslaMate

1. 下载 [teslamate.bar](dist/teslamate.bar?raw=1)，导入 [Metrix.Bar](https://metrix.bar/)。
2. 在「MQTT 服务器」填写接收 [TeslaMate 消息](https://docs.teslamate.org/docs/integrations/mqtt/)的服务器地址。使用受信任证书时填写 `tls://broker.example.com:8883`，在可信内网也可以使用 `tcp://192.168.1.10:1883`。
3. 如需认证，填写只读 MQTT 账号的用户名和密码。仅当 TeslaMate 设置了 `MQTT_NAMESPACE` 时才需要填写「MQTT 命名空间」。
4. 打开面板。如果一直显示「等待车辆数据」，请检查命名空间和账号对 `teslamate/cars/+/…` 或 `teslamate/<命名空间>/cars/+/…` 的订阅权限。

**首次连接后只看到少量数据？** 如果 MQTT 配置和订阅权限正确，可能需要重启服务器上的 TeslaMate 服务。使用下方 Docker 示例部署时，可在服务器的 Compose 配置文件所在目录运行 `docker compose restart teslamate`。重启期间车辆数据记录会短暂中断。

[Docker 示例](https://docs.teslamate.org/docs/installation/docker/)默认仅在容器网络内提供 Mosquitto。请确保电脑能通过内网或 VPN 访问 MQTT 服务，避免将匿名 MQTT 端口暴露到公网。4000 和 3000 是网页端口。

## 查看车辆

- 点击「车辆」「充电」「空调」「胎压」查看详情。关闭面板后恢复自动选择。只有续航数据时，菜单栏直接显示公里数。其他栏目在收到相应读数后出现。
- TeslaMate 上报 Model S、3、X、Y 或 Cybertruck 后，面板和小组件会显示本地绘制的车系插图。车漆、轮毂明暗和尺寸按上报信息近似呈现，车漆未知时使用中性灰。具体年款和轮辐造型可能与实车有差异。车型未知时，面板优先显示电量或续航。
- 充电完成或充电期间断电时可收到通知。车辆在线、车内无人且持续两分钟未上锁时可收到提醒。可在设置中关闭通知。
- 填写「Grafana 地址」后，点击图表图标可打开自己的历史数据看板。
- 在 macOS 和 Windows 上，Metrix.Bar Plus 用户还可以在刘海屏查看充电、预调温度、软件更新和导航进度。导航默认关闭。

## 选择桌面小组件

各尺寸跟随面板中选中的车辆和显示单位。

- **小号**　快速查看电量或续航、当前状态和车锁图标。断开连接或只有历史读数时，车锁图标会隐藏。
- **中号**　同时查看车内温度和续航。以百分比显示电量时，充电期间可看到目标电量和预计剩余时间。
- **大号**　停车时查看车内温度和续航，充电时查看进度、功率和剩余时间。切换到续航显示后，右下角可查看总里程。

## 为什么有些读数没有更新？

- **上次记录**　刚连接时只收到了服务器保留的消息，或已连续五分钟没有新消息。车辆休眠时，读数可能较早。
- **含上次记录**　已收到新消息，部分读数仍来自本地保存的上一次记录。对应数据到达后会自动替换。
- **只看到部分数据**　各项读数会分别到达。如果服务器没有保留某项读数，需要等 TeslaMate 再次发布，没有固定等待时间。若每次重连后都会缺少同一批数据，请检查 MQTT 订阅权限、服务器的消息保留和持久化设置。

重要车况请在 Tesla App 中确认。

## 隐私与权限

看板在后台只读订阅 MQTT 消息，不控制或唤醒车辆，无需 Tesla 账号凭据。普通 TCP 会明文传输 MQTT 凭据和消息。密码保存在系统凭据库，看板在本地保存所选车辆编号和显示单位，并按服务器、用户名和命名空间区分车辆数据。每辆车只保留一份最近读数，包括车名、外观、软件版本、里程、电量、续航、充电上限、门窗与车锁、哨兵模式、温度及胎压。界面会标注历史读数，缓存不会触发提醒。

默认不订阅 VIN、定位或导航。开启导航后，路线消息可能包含坐标。看板只使用目的地和剩余时间，这些信息可能显示在桌面上。仅在点击时通过浏览器打开 Grafana。

## 许可

[Apache-2.0](LICENSE)
