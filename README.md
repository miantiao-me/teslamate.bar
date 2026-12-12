English | [简体中文](README.zh-CN.md)

# TeslaMate for Metrix.Bar

Check your charge level, time to target and vehicle status from your desktop. Switch between vehicles by name and click the battery to toggle between percentage and range in kilometers.

|                                                                                                                  Panel                                                                                                                  |                                                                                                                   Large widget                                                                                                                    |                    Notch                     |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-panel-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-panel-light.webp" /><img alt="Panel" src="docs/en-panel-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-widget-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-widget-light.webp" /><img alt="Large widget" src="docs/en-widget-light.webp" /></picture> | <img alt="Notch" src="docs/en-notch.webp" /> |

|                                                                                                                              Medium widget                                                                                                                              |                                                                                                                            Small widget                                                                                                                             |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-widget-medium-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-widget-medium-light.webp" /><img alt="Medium widget" src="docs/en-widget-medium-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-widget-small-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-widget-small-light.webp" /><img alt="Small widget" src="docs/en-widget-small-light.webp" /></picture> |

## Connect to TeslaMate

1. Download [teslamate.bar](dist/teslamate.bar?raw=1) and import it into [Metrix.Bar](https://metrix.bar/).
2. In **MQTT broker**, enter the address of the broker that receives [TeslaMate messages](https://docs.teslamate.org/docs/integrations/mqtt/). Use `tls://broker.example.com:8883` with a trusted certificate or `tcp://192.168.1.10:1883` on a trusted private network.
3. If required, enter a read-only MQTT username and password. Leave **MQTT namespace** blank unless your installation sets `MQTT_NAMESPACE`.
4. Open the panel. If it keeps waiting for data, check the namespace and subscription permissions for `teslamate/cars/+/…` or `teslamate/<namespace>/cars/+/…`.

**Only a few readings after setup?** If your MQTT settings and subscription permissions are correct, you may need to restart the TeslaMate service on your server. If you used the Docker example below, run `docker compose restart teslamate` from the directory containing your Compose file. Vehicle logging pauses briefly during the restart.

The [Docker example](https://docs.teslamate.org/docs/installation/docker/) keeps Mosquitto inside Docker by default. Your computer needs access to the broker. Use a private network or VPN and keep unauthenticated MQTT off the public internet. Ports 4000 and 3000 serve the web interfaces.

## Check your vehicle

- Select **Vehicle**, **Charging**, **Climate** or **Tires** for details. Closing the panel restores automatic selection. If only range is available, you’ll see it in kilometers. More sections appear as TeslaMate supplies readings.
- The panel and widgets show a local illustration when TeslaMate reports a Model S, 3, X, Y or Cybertruck. Paint, wheel finish and rim size are approximate. Unknown paint appears in neutral gray. Illustrations represent the model family and may differ from your model year or exact wheels. Without a recognized model, the panel highlights charge level or range.
- Charging notifications cover completion and power loss during a charge. An unlocked reminder requires an online vehicle that reports no occupant and stays unlocked for two minutes. You can turn these notifications off in settings.
- Enter a **Grafana URL** to open your own history dashboard from the chart icon.
- On macOS and Windows, Metrix.Bar Plus can show charging, preconditioning, software updates and navigation in the notch. Navigation is off by default.

## Choose a desktop widget

All sizes follow the vehicle and display unit selected in the panel.

- **Small** shows charge or range, status and a lock icon. The icon disappears when disconnected or when only saved readings are available.
- **Medium** adds cabin temperature and range. In percentage mode, you can see the charge target and estimated time remaining while charging.
- **Large** shows cabin temperature and range while parked, then progress, power and time remaining while charging. Select range mode to see the odometer at the bottom right while parked.

## Why are some readings missing or out of date?

- **Last known** appears when the broker has replayed saved messages but no live message has arrived, or after five minutes of silence. Readings can be older while the car sleeps.
- **Includes saved readings** means new messages are arriving, but some values still come from the previous connection. Each one updates automatically as TeslaMate reports it.
- **Only a few readings appear.** Each reading arrives separately. If the broker has no retained value, the dashboard must wait for TeslaMate to publish it again. There is no fixed delay. If the same readings disappear on every reconnect, check subscription permissions, retained messages and broker persistence.

Confirm safety-critical information in the Tesla app.

## Privacy and permissions

The dashboard reads MQTT messages in the background. It cannot control or wake the vehicle and needs no Tesla credentials. Plain TCP sends MQTT credentials and messages without encryption. The password stays in the system credential store. The dashboard stores the selected car ID, battery display unit and one local snapshot per vehicle for the current broker, username and namespace. This includes vehicle name, appearance, software version, mileage, battery, charge limit, door and lock status, Sentry Mode, temperatures and tire pressure. Saved readings are labeled and cannot trigger alerts.

VIN and position topics are excluded. Navigation is off by default. Enabling it subscribes to a route message that can include coordinates. Only the destination and time remaining are used, and they may appear on your desktop. Grafana opens in your browser only when clicked.

## License

[Apache-2.0](LICENSE)
