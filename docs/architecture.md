# Architecture

OpenGarden has two parts: a **bridge** that the garden connects to instead of the vendor's cloud, and a **Home Assistant integration** that talks to the bridge. Phase 1a bridge scaffolding exists in `bridge/` and the CA-header checksum is solved; this document describes the overall architecture and implementation plan. The protocol details are in [protocol.md](protocol.md).

## Overview

```
                    your LAN
 +-----------+      DNS: app5.aerogarden.com -> bridge       +-----------------+
 |           |  TLS :8443   (and plain HTTP :80 for CA)      |                 |
 |  Garden   | --------------------------------------------> |     Bridge      |
 | (Wi-Fi)   | <--------------------------------------------  |  (OpenGarden)   |
 |           |        state reports / commands                |                 |
 +-----------+                                                +--------+--------+
                                                                       |
                                                              local API (HTTP/WebSocket)
                                                                       |
                                                              +--------v--------+
                                                              |  Home Assistant |
                                                              |  custom         |
                                                              |  integration    |
                                                              +-----------------+
```

The garden is configured as it is today (Wi-Fi entered on its touchscreen). The only network change is that the local DNS server answers the garden's cloud hostname with the bridge's LAN address. No internet access is needed for operation.

## Bridge server

A small service, intended to run in a container on the same LAN as the garden.

| Port | Protocol | Purpose |
|---|---|---|
| 80 | HTTP | Serves the bridge's CA certificate. The garden is observed to fetch a CA certificate over plain HTTP before connecting. |
| 8443 | TLS | Accepts the garden's connection using a server certificate signed by the bridge's CA. Handles the 2-second heartbeat and automatic reconnects, and the garden-to-cloud application protocol once decoded. |
| local API port (to be chosen) | HTTP and WebSocket | Exposes garden state and accepts commands from Home Assistant. |

Responsibilities:

- Generate and persist a CA and server certificate for the cloud hostname on first run (matching the CA PEM size/CRLF constraints and server certificate extensions documented in [protocol.md](protocol.md#certificate-compatibility-and-reversibility-notes)), and wrap the CA certificate in the 32-byte `intretech_crc32` container header.
- Keep the garden's connection alive and support an optional passthrough diagnostic forwarding mode on port 8443 that relays TLS sessions upstream while recording bidirectional application bytes for protocol analysis.
- Keep a clean revert path by retaining the ability to serve the vendor CA PEM re-packaged with `intretech_crc32` at an incremented `versionCode`.
- Maintain the current state of each connected garden, keyed by MAC address.
- Translate local API commands into messages for the garden.
- Provide the state in the same shape as the vendor's phone-app API (`GET v1/devices`, `PUT v1/devices/{mac}`, with the decimal string encodings) so that code can be shared with a cloud-based integration if that fallback is ever needed. An optional compatibility mode could also serve the old form-encoded API for the existing community integrations.
- Optionally allow the owner to keep the garden's firmware update path unreachable (for example by not forwarding unknown hostnames), so updates are never applied unexpectedly.

### Local DNS

The bridge does not run DNS. The owner adds a single record on the router or local DNS server (for example in a Pi-hole, AdGuard Home or router host-override list):

```
app5.aerogarden.com  ->  192.168.1.x   (the bridge)
```

The phone app uses the same hostname (`app5.aerogarden.com`), so a house-wide record would send the phone app to the bridge as well, and the app would stop working. The record should therefore apply to the garden's address only: a per-client rule in AdGuard Home or Pi-hole, or a router destination-NAT rule that matches the garden's source address on ports 80 and 8443. Removing the rule restores the original behaviour.

## Home Assistant integration

A custom integration (HACS-installable) in `custom_components/opengarden/`, using local polling or push from the bridge's local API. Config flow: bridge address, optional token.

### Planned entities

Per garden (one device per MAC):

| Entity | Type | Source field |
|---|---|---|
| Light | `light` (on/off, brightness) | `light.status`, `light.dimming` |
| Light schedule on / off time | `time` | `light.cycle` |
| Sunrise / sunset ramp duration | `number` (minutes) | `light.sunrise`, `light.sunset` |
| Sunrise/sunset ramp enabled | `switch` | `light.sunriseSunsetEnabled` |
| Vacation mode | `switch` | `light.vacationModeEnabled` |
| Pump | `switch` | `pump.status` |
| Pump minutes on / off | `number` | `pump.cycle` |
| Pump test | `button` | `pump.performTest` |
| Drain | `button` or `switch` | `pump.drain` |
| Low-water safety mode | `switch` | `pump.pumpSafetyMode` |
| Water level | `sensor` (low / medium / high) | `pump.waterLevel` |
| Water needed | `binary_sensor` | `pump.shortage` |
| Plant food needed | `binary_sensor` | `nutrition.shortage` |
| Plant food days left | `sensor` | `nutrition.reminder` |
| Plant food reminder | `switch` | `nutrition.reminderFlag` |
| Days planted / days until harvest | `sensor` | `plant.daysPlanted`, `plant.totalDaysUntilHarvest` |
| Connectivity | `binary_sensor` | `isOnline` |
| Clock sync | `button` | `clock` |
| Firmware version, IP address, SSID | diagnostic `sensor` | `version.*`, `network.*` |

Some entities depend on open questions in the protocol reference (for example the exact meaning of `light.status` versus `light.temporaryStatus`, and whether a Bounty Elite reports one zone or two).

## Development phases

| Phase | Goal | Status |
|---|---|---|
| 0. Research | Document the phone-app API, state model, encodings and LAN frames; survey prior work | Done (see docs) |
| 1a. Initial capture | Stand up a listener on port 80 and 8443 with a local CA, point the garden at it through DNS, and test CA acceptance and transport behaviour | Done — HTTP exchange and TLS enforcement verified; 32-byte header checksum (`intretech_crc32`) subsequently decoded |
| 1b. Passthrough logging | Update `bridge/certs.py` and `bridge/server.py` with dynamic `intretech_crc32` header generation, compatible certificates, and optional passthrough diagnostic forwarding to `app5.aerogarden.com:8443` while recording bidirectional plaintext traffic under a temporary per-device rule | Ready to implement |
| 2. Decode | Work out framing, authentication, state reports, and commands of the garden-to-cloud protocol from the Phase 1b logs | Next after Phase 1b |
| 3. Standalone bridge | Replace passthrough forwarding with a local protocol handler, state model, local API, and persistence so the garden operates with zero external service dependency | Planned |
| 4. Home Assistant | Custom integration (`custom_components/opengarden/`) with the entity set above; HACS packaging | Planned |
| 5. Hardening | Documentation, container image, tests against recorded traffic, handling of multiple gardens and of firmware updates | Planned |

**Phase 1a result and unblocking.** In Phase 1a, the garden reached the bridge,
fetched the CA over HTTP, accepted the original vendor CA bytes served back
verbatim, and rejected a replacement CA lacking valid computed header fields.
By cross-checking `CA-KFW-2041-DIGI-G2.bin`, `CA-MFW-2041-DIGI-G2.bin`, and the
bundled BLE grow-light firmware image `assets/AeroGarden_HW-V9.0_SW-V0.02.bin`
from the legacy app, both computed header fields were identified as a
bit-by-bit right-shifting (LSB-first) CRC-32 with `init = 0`, `xorout = 0`, and
polynomial `0x04C11DB7` (`intretech_crc32` — full details and verification in
[protocol.md](protocol.md#the-header-checksum-algorithm-intretech_crc32)).

**Updated next steps:**

1. **Phase 1b (local CA + passthrough diagnostic logging):** Update `bridge/certs.py` (CRLF CA PEM `<= 1316` bytes, backdated validity window `2015-01-01`..`2038-01-15`, `BasicConstraints`, `KeyUsage`, `ExtendedKeyUsage`, `SubjectKeyIdentifier`, `AuthorityKeyIdentifier`) and `bridge/server.py` (dynamic `intretech_crc32` header wrapping, vendor-CA revert helper, and optional passthrough forwarding to `app5.aerogarden.com:8443` that logs bidirectional plaintext traffic). Enable a temporary, reversible per-device local DNS or router forwarding rule for the garden (`192.168.1.x`) while the phone app continues using the real service, then exercise normal operations (connect, heartbeat, light toggle/dimming, pump control, schedule changes).
2. **Phase 2 & 3 (decode + standalone local bridge):** Document the captured application protocol in `docs/protocol.md` and replace passthrough forwarding with a fully local handler so the garden runs with no internet or cloud dependency.
3. **Phase 4 (Home Assistant integration):** Connect `custom_components/opengarden/` to the local bridge API (with the documented cloud REST API in [protocol.md](protocol.md) remaining available as an independent option).
4. **LAN port 8080 note:** Port 8080 was checked on a Bounty Elite: it accepts a TCP connection but returns nothing to `C5` frames or a plain read, so it is not a usable local interface for this model.

## Safety principles

- Do not send unknown or guessed bytes to a garden. Only replay documented frames or messages observed in real traffic.
- Keep every network change reversible (a single DNS record).
- The bridge never stores or logs the Wi-Fi password, account credentials or tokens.
