# Architecture

OpenGarden provides **100% local (`local_push`) control** for AeroGarden Wi-Fi units in two deployment shapes:

1. **Self-contained Home Assistant integration (primary):** `custom_components/opengarden/` runs both the HTTP CA endpoint and the `TLSv1.2` WebSocket hub directly inside Home Assistant — no extra container or external bridge required. It also bundles a zero-dependency animated SVG Lovelace card (`custom:opengarden-card`).
2. **Standalone Docker/Python bridge (optional):** `bridge/` runs the same CA + TLS WebSocket engine outside Home Assistant for capture/passthrough debugging (`passthrough`, `capture-local`, `stock-probe`, `revert`) or split HTTP-80 / HA-IP setups.

Full wire details live in [protocol.md](protocol.md).

## Overview

```
                                    your LAN
 +-----------+   DNS: app5.aerogarden.com -> HA (or bridge)   +-------------------------+
 |           |   HTTP :80 -> /api/Admin/GetCA & GetFile        |  Home Assistant         |
 |  Garden   | ----------------------------------------------> |  OpenGarden Integration |
 | (Wi-Fi)   |   TLSv1.2 :<websocketPort> (default 8443)       |  - GetCA/GetFile views  |
 |           | <---------------------------------------------> |  - In-process WSS hub   |
 +-----------+   &*#S#*&{...}&*#E#*& JSON (local_push)         |  - Entities + SVG Card  |
                                                               +-------------------------+
```

The garden keeps its normal Wi-Fi configuration entered on the touchscreen. The only network change is a local DNS A record pointing `app5.aerogarden.com` at your Home Assistant host (or standalone bridge). After fetching the local CA over plain HTTP on port 80, the garden connects with zero internet dependency.

## Local Hub (`custom_components/opengarden/`)

| Endpoint / Port | Transport | Purpose |
|---|---|---|
| `:80` (`/api/Admin/GetCA`, `/api/Admin/GetFile`) | HTTP | Registers directly on Home Assistant's HTTP server when HA listens on plain HTTP `:80` (`http_mode: auto`), or falls back to an in-process standalone HTTP server. Returns `intretech_crc32`-wrapped CA metadata and binary, including `websocketHost` / `websocketPort`. |
| `:8443` (configurable via `tls_port`) | TLSv1.2 (`AES128-SHA`) + WebSocket | Accepts the garden's persistent connection (`x-ais-aerogarden:1`), authenticates by MAC (`command: 1`), suppresses cloud OTA (`command: 6`), acknowledges 45 s heartbeats (`command: 5`), processes `plantStatus` updates (`command: 3`), and pushes `plantConfig` control frames (`command: 2`). |
| `/opengarden/opengarden-card.js` | HTTP static | Bundled animated SVG card auto-registered in storage-mode Lovelace resources. |

### `GetCA` Steering & Split-Port Deployments

Firmware analysis of `AeroGarden_KFW-V0.47.bin` (`FUN_08044ca8`, `FUN_08046014`) confirms that only `http://app5.aerogarden.com/api/Admin/GetCA...` is hardcoded in flash, while `websocketHost` and `websocketPort` returned by `GetCA` are honored dynamically in RAM. Users whose Home Assistant instance does not bind port `80` (for example behind HTTPS or a reverse proxy) can point `app5.aerogarden.com` at a minimal port-80 responder (`bridge/`) configured to return HA's IP and OpenGarden `tls_port`.

### Local DNS

Only `app5.aerogarden.com` needs a local override:

```
app5.aerogarden.com  ->  192.168.1.x   (Home Assistant or standalone bridge)
```

Because the official mobile app shares the same hostname over HTTPS (`:443`), a router-wide DNS record blocks the official app while on LAN unless you scope the override per-client (AdGuard Home / Pi-hole / policy DNS) or run `bridge/` with `:443` passthrough.

## Exposed Home Assistant Entities (`v0.1.8`)

Per connected garden (`unique_id` keyed by normalized MAC address):

| Entity | Platform | Wire field (`plantStatus` / `plantConfig`) |
|---|---|---|
| Grow Light (on/off, brightness 1–100%) | `light` | `lightDimming`, `lightCycle`, `lightTemp` |
| Water Pump (`switch.*_pump_test`, unique id kept from the old Pump Test) | `switch` | manual hold kept by the hub, not `pumpStat`; on = `pumpTest: 1` re-sent every 40 s; off = stop re-sending; attribute `finishing_run` |
| Sunrise & Sunset | `switch` | `sunFunStatus` (writes `sunFunSwitch: 1` idempotently) |
| Vacation Mode | `switch` | `vacationMode` |
| Audio Alerts | `switch` | `audioAlarmStat` + `audioAlarmCycleSet` + `audioAlarmCycle` |
| Sunrise / Sunset Duration | `number` (min) | Paired `sunRise` + `sunSet` (`sunFunSwitch: 0`) |
| Nutrient Cycle / Days Planted | `number` (d) | `nutriCycle`, `plantedDay` |
| Pump On / Off Duration | `number` (min) | `pumpCycle` (`{on:04x}{off:04x}`) |
| Light On / Off Time | `time` | `lightCycle` (`onHH onMM offHH offMM`) |
| Audio Alerts Start / End | `time` | `audioAlarmCycle` + `audioAlarmCycleSet` + `audioAlarmStat` |
| Plant Type | `select` | `plantedType` (`0..8`) |
| Reset Plant Food | `button` | `nutriRemindDay` + `nutriStatus: 2` |
| Snooze Low Water (4 h) | `button` | `pumpRemind4Hour: 1` |
| Sync Clock | `button` | `clock` (`HHMMSS` local time); same code path as the automatic sync below |
| Water Level, Plant Food Reminder, Light Schedule, Pump Schedule, Garden Clock | `sensor` | `pumpLevel`/`pumpAlarmFlag`, `nutriRemindDay`, `lightCycle`, `pumpCycle`, `clock` |
| Firmware, IP Address, Wi-Fi SSID (disabled by default) | diagnostic `sensor` | `swVersion`, `device_ip`, `bwConnectedSsid` |
| Connected, Low Water, Add Plant Food, Pump Running | `binary_sensor` | WebSocket state, `pumpLevel`/`pumpAlarmFlag`, `nutriRemindDay`/`nutriAlarmFlag`/`nutriStatusFlag`, `pumpStat` |
| Hydro Mode, Pump Safety Mode (read-only) | diagnostic `binary_sensor` | `pumpHydro`, `pumpSafetyMode` |

### Availability

Every entity except **Connected** is `unavailable` unless the garden is connected **and** has sent at least one `plantStatus` in the current session. A new session (`command: 1`) discards the previous session's readings, so for the ~5 s until the first report nothing stale or made-up is shown (before `v0.1.8` an empty state read as "Low Water" and "Add Plant Food" for a few seconds after every Home Assistant restart). **Connected** is always available and shows the socket state.

## Automatic Clock Sync (`hub.py`, since `v0.1.6`)

The garden has no battery-backed clock and no time server once it is local: after any power loss it boots at `00:00:00`, and its light schedule runs off that clock. The hub therefore keeps the clock right by itself; there is no option, automation or helper entity for it. All three paths call `OpenGardenHub.async_sync_clock()`, which pushes `plantConfig.clock` = Home Assistant's local time (`dt_util.now()`).

| Trigger | Rule |
|---|---|
| **New session** | The first `plantStatus` after every `command: 1` forces a sync (the MCU ignores a clock sent before it reports). The garden can reboot and reconnect in ~17 s, well inside the 90 s read timeout of the old socket, so `binary_sensor.*_connected` may never turn `off`; that is why this lives in the hub and not in an automation. The superseded socket is closed when the new one authenticates. |
| **Drift watchdog** | Every `plantStatus` (~5 s) compares the reported clock with local time using circular 24 h distance (`clock_drift_seconds`, so 23:59:59 vs 00:00:02 is 3 s). More than 60 s off: sync again, at most 3 attempts 15 s apart, then one per 10 min. The counter resets as soon as the clock reads right. Covers a dropped frame, an MCU-only reset and DST changes. |
| **Daily** | 03:05 local time (`async_track_time_change`, after the 02:00 DST switch), for every connected garden. Removes quartz drift (~6 s/day measured). Unsubscribed in `async_stop`. |

Each automatic sync logs one `INFO` line: `OpenGarden auto-synced clock for <MAC> (connect | drift Ns | daily): <old> -> <new>`. Home Assistant's default log level hides it; to see it set `logger: logs: custom_components.opengarden: info`. Otherwise check `sensor.*_garden_clock` against local time (within one ~5 s report).

## Dashboard Card (`www/opengarden-card.js`)

One zero-dependency ES module, served from `/opengarden/opengarden-card.js` and registered as a storage-mode Lovelace resource with `?v=<manifest version>` (bumping the manifest version is what refreshes browsers). It finds the garden's entities by itself from the device; nothing is stored outside Home Assistant.

- **Grow light** and **Water pump** rows are real switches (`light.*_grow_light`, `switch.*_pump_test`). They are enabled only while `binary_sensor.*_connected` is `on` and the target entity has a usable state (a button entity only has to be not `unavailable`); the pump switch shows only the manual pump; the status text adds "Running on schedule" (from `binary_sensor.*_pump_running`) and "Stopping" (attribute `finishing_run`).
- **What the pump switch does:** a plain manual on/off, separate from the schedule. The firmware has no "pump on" or "pump off" command, only a test run (`pumpTest: 1`) that stops by itself about 60 s later; sending it again restarts that 60 s (measured live). So on sends a test run and the hub re-sends it every 40 s while the switch is on; off stops re-sending, and the pump stops when the last run ends (up to about a minute; the card says "Stopping"). Measured: neither re-sending nor changing `pumpCycle` ends a test run early, so there is no instant stop. The switch turns itself off when the garden disconnects or Home Assistant restarts. It does not check the water level: the garden's own firmware decides, and it was seen pumping for days while reporting low water. The garden keeps its own schedule (`number.*_pump_on_duration` / `*_pump_off_duration`) either way, and the switch cannot stop a scheduled run.
- **Care bar:** water level with **Snooze 4h** (only while low water is active) and plant food with **Log fed** (`button.*_reset_plant_food`, restarts the nutrient countdown; "Logged" appears only after Home Assistant accepted the call). With no usable reading it says so instead of "ok".
- **Tips strip:** built-in (offline) care tips per plant type and growth stage, taken from `select.*_plant_type` and `number.*_days_planted`, with plant trivia mixed in. With an unknown plant age it shows age-independent tips and no stage label. Rotation pauses on hover, keyboard focus, hidden tab, off-screen card, offline garden and `prefers-reduced-motion`.
- **Layout:** container queries, usable from 320 px wide; the settings dialog becomes a full-height sheet at 680 px and below. Optional `settings_hash` / `schedule_hash` open Bubble Card popups instead of the built-in dialog.

Preview without Home Assistant: load the module in a plain HTML page, call `setConfig({})` and assign a fake `hass` object with the states above.

## Known Limits

- **Farm 12/24 (two zones on one MAC):** state is kept per MAC, so the left and right zones (`chooseGarden` 0/1) would overwrite each other. Untested hardware.
- `sensor.*_garden_clock` changes on every report (~5 s) and is recorded each time; exclude it from the recorder if history size matters.
- Auto clock sync cannot be switched off and always uses Home Assistant's time zone.

## Development Phases

| Phase | Goal | Status |
|---|---|---|
| 0. Research | Document the phone-app REST API, state model, encodings, and prior work | **Done** |
| 1a. Initial capture | Test CA exchange, TLS enforcement, and solve `intretech_crc32` 32-byte header | **Done** |
| 1b. Passthrough logging | Capture live plaintext TLS/WebSocket traffic (`bridge/` passthrough) | **Done** |
| 2. Protocol decode | Decode commands `0–7`, `plantStatus`, `plantConfig`, and verify locally | **Done** |
| 3. Standalone bridge | Local WebSocket handler, dynamic CA packaging, stock-CA revert (`bridge/`) | **Done** |
| 4. Home Assistant | Self-contained integration, HA Marketplace install, animated SVG card (`v0.1.4`), automatic clock sync (`v0.1.6`), pump switch and care tips on the card (`v0.1.7`), manual pump hold (`v0.1.9`) | **Done** |
| 5. Firmware verification | Decompile `AeroGarden_KFW-V0.47.bin` (MT7682) to confirm volatile RAM CA, all 22 `plantConfig` keys, UART1 protocol, and rollback safety | **Done** |

## Safety & Rollback Principles

- **Volatile RAM CA only:** Firmware analysis (`FUN_08045f80`) proves downloaded CA certificates and `GetCA` metadata stay strictly in volatile BSS RAM — zero flash writes occur. Removing the `app5.aerogarden.com` DNS record and power-cycling the garden immediately restores factory DigiCert G2 trust.
- **No firmware flashing required:** All stock touchscreen schedules, safety logic, and physical controls continue working unmodified.
- **In-session revert option:** Enabling *Restore Stock Cloud CA (DigiCert G2)* in the integration options serves the original DigiCert Global Root G2 certificate at a bumped `versionCode` for reconnecting without an unplug.
- **Privacy:** Local bridge/integration code never stores or logs cloud account passwords or tokens.
