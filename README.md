<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo.svg" />
    <img alt="OpenGarden" src="assets/logo.svg" width="460" />
  </picture>
</p>

<p align="center">
  <a href="https://github.com/nphil/opengarden/releases"><img alt="Release" src="https://img.shields.io/github/v/release/nphil/opengarden?style=flat-square&color=2f855a" /></a>
  <img alt="Home Assistant 2026.6+" src="https://img.shields.io/badge/Home%20Assistant-2026.6%2B-38bdf8?style=flat-square" />
  <img alt="Local Push" src="https://img.shields.io/badge/IoT%20Class-local__push-f2b84b?style=flat-square" />
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-slate?style=flat-square" /></a>
</p>

Local control for AeroGarden Wi-Fi gardens, with a self-contained Home Assistant integration and animated dashboard card — no cloud dependency after setup.

AeroGarden Wi-Fi gardens (Bounty Elite and relatives) normally rely on the vendor's cloud service (`app5.aerogarden.com`). OpenGarden replaces that cloud link locally inside Home Assistant: it distributes a locally signed CA certificate using the decoded 32-byte `intretech_crc32` framing on port `80`, terminates the garden's TLS WebSocket connection in-process on port `8443`, exposes every hardware control and status entity via instant `local_push`, and bundles a custom animated SVG Lovelace card (`custom:opengarden-card`).

---

## Status

| Area | State |
|---|---|
| Home Assistant integration & custom card | **Working (`v0.1.10`)** — installable via HA Marketplace / HACS |
| Garden-to-cloud TLS & WebSocket protocol | Decoded (`&*#S#*&{...}&*#E#*&`, commands `0–7`, live `plantStatus` & `plantConfig`) |
| CA trust file framing (`intretech_crc32`) | Decoded 5-for-5 and generated dynamically with one-click Stock CA revert |
| Standalone Docker/Python bridge (`bridge/`) | Working (`local`, `passthrough`, `capture-local`, `stock-probe`, `revert`) |
| Phone-app-to-cloud REST API (`v1/*`) | Documented in [docs/protocol.md](docs/protocol.md) |

---

## Quick Setup (Home Assistant)

1. **Install via Home Assistant Marketplace** (or HACS):
   - Open **Settings → Marketplace** (or **HACS** on older HA) → add custom repository `https://github.com/nphil/opengarden` as **Integration**.
   - Install **OpenGarden** and restart Home Assistant.
2. **Add the integration:**
   - Open **Settings → Devices & Services → Add Integration → OpenGarden**.
   - If Home Assistant serves plain HTTP on port `80` (HA OS default since `2026.8`), OpenGarden automatically registers `/api/Admin/GetCA` and `/api/Admin/GetFile` on HA's HTTP server. Otherwise it runs an in-process port-`80` listener (or you can run `bridge/` separately).
3. **Point local DNS** for `app5.aerogarden.com` to your Home Assistant IP (on your router's Local DNS or per-client in AdGuard/Pi-hole), then reconnect the garden's Wi-Fi or power-cycle it once.
   - As soon as the garden fetches the local CA (`versionCode: 300003`) and opens port `8443`, its device and all entities appear automatically.

> **Using the official mobile app during local mode:** The phone app also talks to `app5.aerogarden.com` over HTTPS (`443`). If your DNS override is network-wide rather than per-client, use cellular data when opening the official app, or place the DNS rule on the garden's IP/client only (or use `bridge/` with port `443` passthrough).

---

## Exposed Hardware Entities

Every connected garden creates a device with full local control and real-time push updates:

| Category | Entities |
|---|---|
| **Grow Light** | `light.*_grow_light` (on/off + 1–100% dimming), `time.*_light_on_time`, `time.*_light_off_time`, `switch.*_sunrise_sunset`, `number.*_sunrise_duration`, `number.*_sunset_duration` |
| **Pump & Hydro** | `switch.*_pump_test` (manual Water Pump), `binary_sensor.*_pump_running`, `number.*_pump_on_duration`, `number.*_pump_off_duration`, read-only `binary_sensor.*_hydro_mode`, `binary_sensor.*_pump_safety_mode` |
| **Water & Nutrients** | `sensor.*_water_level` (`ok`/`low`), `binary_sensor.*_low_water`, `button.*_snooze_low_water` (4 h snooze), `sensor.*_plant_food_reminder`, `binary_sensor.*_add_plant_food`, `number.*_nutrient_cycle`, `button.*_reset_plant_food` |
| **Crop & Modes** | `select.*_plant_type` (Herbs, Tomatoes, Lettuce, Peppers, Flowers, Seed Starter, Grow Bowl, Custom, Microgreens), `number.*_days_planted`, `switch.*_vacation_mode`, `switch.*_audio_alerts`, `time.*_audio_alerts_start`, `time.*_audio_alerts_end`, `button.*_sync_clock` (clock also auto-syncs on reconnect/power restore, drift > 60 s, and daily at 03:05 local time) |
| **Status & Diagnostics** | `binary_sensor.*_connected`, `sensor.*_light_schedule`, `sensor.*_pump_schedule`, `sensor.*_garden_clock`, plus diagnostic sensors (`firmware`, `ip_address`, `wifi_ssid`, disabled by default) |

---

## Animated Custom Card (`custom:opengarden-card`)

OpenGarden automatically serves and registers `/opengarden/opengarden-card.js` in storage-mode Lovelace dashboards. It auto-discovers your garden entities with zero required fields:

```yaml
type: custom:opengarden-card
name: Bounty Elite # optional
# device_id: "..." # optional if you run multiple gardens
# settings_hash: "#garden-settings" # optional Bubble Card popup override
# schedule_hash: "#garden-schedule" # optional Bubble Card popup override
```

Features:
- Architectural side-elevation SVG of the Bounty Elite with a live brightness light cone, subtly swaying canopy when lit, low-water indicator, and animated water waves, bubbles, and root droplets while the pump runs (respecting `prefers-reduced-motion`).
- Theme-aware light/dark styling, unified grow-light and water-pump switches, separated safe plant-food & low-water actions, stage-aware hydroponic care tips & botanical tidbits for all 9 plant types, and a responsive mobile-sheet controls dialog.

---

## Rollback to Stock Cloud

Because the garden stores the downloaded CA certificate and WebSocket endpoint **only in volatile RAM** (never in flash), rolling back to stock requires no flash changes:

1. Remove your `app5.aerogarden.com` local DNS rule and power-cycle the garden (instant factory restore).
2. *(Optional, without unplugging)* Enable **Restore Stock Cloud CA (DigiCert G2)** in **Settings → Devices & Services → OpenGarden → Configure**, submit, reconnect Wi-Fi, then remove the DNS rule.

---

## Supported Hardware

| Model | Wi-Fi chip (per public filings and app analysis) | Status |
|---|---|---|
| AeroGarden Bounty Elite | Marvell 88MC200 + 88W8801, or MediaTek MT7682 in later revisions | **Verified working** (full local read & control) |
| AeroGarden Bounty / Bounty Basic | Same family | Expected to work the same way, untested |
| AeroGarden Farm 12 / 24 series | Same family | Expected, untested (plus LAN port `8080` lift documented in [docs/protocol.md](docs/protocol.md)) |
| Harvest Elite / Harvest Classic | Marvell or MediaTek (SoftAP provisioning flow) | Provisioning documented; untested |
| Stem / Tabletop / Trio grow lights | Bluetooth LE only | Out of scope (covered by existing BLE integrations) |

---

## Documentation & Project Structure

- [docs/protocol.md](docs/protocol.md): Cloud REST API, decoded WebSocket protocol, `intretech_crc32` framing, LAN port `8080`, SoftAP provisioning, and BLE notes.
- [docs/architecture.md](docs/architecture.md): Bridge and Home Assistant design, entity availability, automatic clock sync, dashboard card behaviour, known limits.
- [AGENTS.md](AGENTS.md): Map for contributors and coding agents (layout, tests, release steps, rules).
- [docs/research.md](docs/research.md): Company/cloud history and prior community work.

```text
opengarden/
  assets/                    Vector brand icons and light/dark logos
  custom_components/
    opengarden/              Self-contained Home Assistant integration + brand/ + www/opengarden-card.js
  bridge/                    Optional standalone Docker/Python bridge & capture/passthrough tool
  docs/                      Protocol, architecture, and research documentation
  tests/                     Hub unit tests (clock sync, availability, lifecycle)
```

## Credits & Disclaimer

OpenGarden builds on public research by **dalinicus**, **jacobdonenfeld**, **ksheumaker**, **epotex**, **vagelim**, **sionide21**, **ethanfritzt**, and **c99koder**. See [docs/research.md](docs/research.md).

OpenGarden is an independent project and is not affiliated with or endorsed by AeroGrow, Scotts Miracle-Gro, or Intretech. "AeroGarden" is a trademark of its owner. Use it only with hardware you own on networks you control. MIT License — see [LICENSE](LICENSE).
