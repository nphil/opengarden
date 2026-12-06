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

## Exposed Home Assistant Entities (`v0.1.4`)

Per connected garden (`unique_id` keyed by normalized MAC address):

| Entity | Platform | Wire field (`plantStatus` / `plantConfig`) |
|---|---|---|
| Grow Light (on/off, brightness 1–100%) | `light` | `lightDimming`, `lightCycle`, `lightTemp` |
| Pump Test | `switch` | `pumpTest: 1` / `pumpCycle` |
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
| Sync Clock | `button` | `clock` (`HHMMSS` local time) |
| Water Level, Plant Food Reminder, Light Schedule, Pump Schedule, Garden Clock | `sensor` | `pumpLevel`/`pumpAlarmFlag`, `nutriRemindDay`, `lightCycle`, `pumpCycle`, `clock` |
| Firmware, IP Address, Wi-Fi SSID (disabled by default) | diagnostic `sensor` | `swVersion`, `device_ip`, `bwConnectedSsid` |
| Connected, Low Water, Add Plant Food, Pump Running | `binary_sensor` | WebSocket state, `pumpLevel`/`pumpAlarmFlag`, `nutriRemindDay`/`nutriAlarmFlag`/`nutriStatusFlag`, `pumpStat` |
| Hydro Mode, Pump Safety Mode (read-only) | diagnostic `binary_sensor` | `pumpHydro`, `pumpSafetyMode` |

## Development Phases

| Phase | Goal | Status |
|---|---|---|
| 0. Research | Document the phone-app REST API, state model, encodings, and prior work | **Done** |
| 1a. Initial capture | Test CA exchange, TLS enforcement, and solve `intretech_crc32` 32-byte header | **Done** |
| 1b. Passthrough logging | Capture live plaintext TLS/WebSocket traffic (`bridge/` passthrough) | **Done** |
| 2. Protocol decode | Decode commands `0–7`, `plantStatus`, `plantConfig`, and verify locally | **Done** |
| 3. Standalone bridge | Local WebSocket handler, dynamic CA packaging, stock-CA revert (`bridge/`) | **Done** |
| 4. Home Assistant | Self-contained integration, HA Marketplace install, animated SVG card (`v0.1.4`) | **Done** |
| 5. Firmware verification | Decompile `AeroGarden_KFW-V0.47.bin` (MT7682) to confirm volatile RAM CA, all 22 `plantConfig` keys, UART1 protocol, and rollback safety | **Done** |

## Safety & Rollback Principles

- **Volatile RAM CA only:** Firmware analysis (`FUN_08045f80`) proves downloaded CA certificates and `GetCA` metadata stay strictly in volatile BSS RAM — zero flash writes occur. Removing the `app5.aerogarden.com` DNS record and power-cycling the garden immediately restores factory DigiCert G2 trust.
- **No firmware flashing required:** All stock touchscreen schedules, safety logic, and physical controls continue working unmodified.
- **In-session revert option:** Enabling *Restore Stock Cloud CA (DigiCert G2)* in the integration options serves the original DigiCert Global Root G2 certificate at a bumped `versionCode` for reconnecting without an unplug.
- **Privacy:** Local bridge/integration code never stores or logs cloud account passwords or tokens.
