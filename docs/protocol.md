# OpenGarden protocol reference

This document collects what is known about how AeroGarden Wi-Fi gardens, the official apps and the vendor's cloud service exchange data. It is derived from static analysis of the two official Android apps, public community work, and observation of a garden's connection behaviour on the owner's own network.

Evidence labels used below:

- **[APP]** found by static analysis of the official Android app (new app 2.1.4 or old app 1.6.16)
- **[OBS]** observed on the owner's own network
- **[FW]** verified by static analysis of `AeroGarden_KFW-V0.47.bin` (MT7682 Wi-Fi firmware)
- **[INF]** inference, not proven

All MAC addresses in this document are placeholders (`AA:BB:CC:DD:EE:FF`) and LAN addresses are generic (`192.168.1.x`). The one real fixed address is `192.168.10.1`, the garden's own SoftAP address during Wi-Fi provisioning.

Contents:

1. [Cloud REST API](#cloud-rest-api)
2. [Device state model](#device-state-model)
3. [String encodings](#string-encodings)
4. [Garden-to-cloud connection](#garden-to-cloud-connection)
5. [LAN TCP port 8080](#lan-tcp-port-8080)
6. [Wi-Fi provisioning (SoftAP)](#wi-fi-provisioning-softap)
7. [Old cloud API](#old-cloud-api)
8. [BLE grow light protocol](#ble-grow-light-protocol)
9. [Hardware](#hardware)
10. [Resolved & open questions](#resolved--open-questions)

There are two separate communication links, and the apps only show the first:

| Link | Description | Status |
|---|---|---|
| A | Phone app to cloud (REST `v1/*` plus a Firebase listener for live state) | Documented in sections 1–3 |
| B | Garden to cloud (what the garden itself sends and receives) | **Decoded and verified** (live capture + `KFW-V0.47` firmware analysis, section 4) |

---

## Cloud REST API

Used by the current official app (package `com.aerogarden.app` 2.1.4, a Flutter application). **[APP]**

### Base URLs

| Environment | Base URL |
|---|---|
| production | `https://app5.aerogarden.com/` |
| staging | `https://app5-rc.aerogarden.com/` |
| development | `https://app5-dev.aerogarden.com/` |

All paths below are relative to the base URL. Request and response bodies are JSON (`content-type: application/json`).

The app also uses Firebase (Authentication, Firestore, Cloud Messaging, Remote Config). Firebase is not part of the garden control path; see [Live state](#live-state-firestore).

### Headers

| Header | Value |
|---|---|
| `x-ping-access-token` | The access token (a JWT) returned by login. **Not** an `Authorization: Bearer` header. |
| `x-trans-id` | A random UUID v4, one per request |
| `x-app-version` | The app version string |

Login and refresh calls are sent without the token header.

### Authentication flow

1. `POST v1/users/login/site` with e-mail and password returns tokens.
2. Every later request carries `x-ping-access-token: <access_token>`.
3. The app decodes the JWT to read its expiry. On a `401` it calls `v1/users/refresh-token` with the stored refresh token, stores the new tokens and retries the request once. If the refresh fails the user is logged out.
4. After login the app calls `GET v1/users/firebase-token` and signs in to Firebase with the returned custom token. This is only needed for the live-state listener.

| Method and path | Request | Response |
|---|---|---|
| `POST v1/users/login/site` | `{"email", "password"}` | login object (below) |
| `POST v1/users/send-otp` | `{"email"}` | `{"email", "sessionId"}` |
| `POST v1/users/login-otp` | `{"otp", "sessionId"}` | login object |
| `POST v1/users/native-social-login` | `{"provider": "google", "idToken"}` | login object **[INF]** |
| `GET v1/users/login/idp?provider=apple` | query only | `{"redirectUrl", "sessionId"}` |
| `GET v1/users/oauth-return?continueToken=..&sessionId=..` | query only (`accept: application/json`) | login object **[INF]** |
| `POST v1/users/reset-password` | `{"email"}` | ok |
| `POST v1/users/register` | `{"email", "password", "firstName", "lastName"}` | `{"authType", "creationDate", "customerId", "customerNo", "email", "enabled", "firstName", "lastModified", "lastName", "login"}` |
| `POST v1/users/refresh-token` | `{"refreshToken"}` | `{"access_token", "refresh_token", "firebase_token"}` |
| `GET v1/users/firebase-token` | none (token header) | `{"customToken"}` |

The login object contains: `usid`, `access_token`, `id_token`, `refresh_token`, `expires_in`, `refresh_token_expires_in`, `token_type`, `customer_id`, `enc_user_id`, `idp_access_token`, `idp_refresh_token`, `email`.

There is no account-deletion endpoint in the app's user resource.

### Error contract

Error bodies are JSON `{"message": "<string>"}` and the app branches on the message text:

| Status | Message | Meaning |
|---|---|---|
| 400 | last word is an `ApiModel` name (e.g. `...BountyElite`) | wrong garden model chosen when adding a device |
| 401 | `Invalid email and/or password.` | bad credentials (any other 401 triggers a token refresh) |
| 401 | `Missing access token` | no token header (observed on an unauthenticated request) |
| 403 | `Device has already been added to another user.` | device claimed by another account |
| 403 | `Account is locked` | |
| 409 | `Device has already been added to this user.` | |
| 409 | `Account already registered.` | |
| 409 | `Password reset required` | |

### Device endpoints

`{id}` is the garden's MAC address as returned by the server in `macAddress`. **[APP]**

| Method and path | Request body or query | Response |
|---|---|---|
| `GET v1/devices?metadata=true&light=true` | query | list of device state objects |
| `GET v1/devices/{id}?alarm=true` | query | list of device state objects; the app uses the entry whose `side` is `"Right"` **[INF]** |
| `POST v1/devices` | `{"deviceID", "deviceModel", "metadata": {"name"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (name) | `{"metadata": {"name"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (image) | `{"metadata": {"image"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (alarm) | `{"side", "alarm": {"enabled", "cycle"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (nutrient) | `{"side", "nutrition": {"cycle", "reminder", "reminderFlag"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (pump) | `{"side", "pump": {"status", "cycle", "shortageReminder", "pumpSafetyMode", "performTest", "drain"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (light) | `{"side", "light": {"status", "cycle", "temporaryStatus", "dimming", "sunrise", "sunset", "sunriseSunsetEnabled", "vacationModeEnabled"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (quick plant) | `{"side", "plant": {"plantType", "daysPlanted": 0}, "light": {"cycle"}, "nutrition": {"reminder", "cycle": 28}, "pump": {"cycle", "pumpSafetyMode": false}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}` (clock) | `{"clock": {"clock", "timezone"}}` | `{"macAddress"}` |
| `PUT v1/devices/{id}/environment` | `{"environment": ...}` (value type not decoded) | `{"macAddress"}` |
| `PUT v1/devices/sync/time` | `{"clock", "timezone"}` (applies to all gardens) | ok |
| `GET v1/devices/notifications` | none | `{"waterNotificationEnabled", "nutrientNotificationEnabled"}` |
| `PUT v1/devices/notifications` | `{"waterNotificationEnabled", "nutrientNotificationEnabled", "tipNotificationEnabled"}` | ok |
| `DELETE v1/devices/{id}` | none | ok |

Notes:

- The update response contains one field, `macAddress`.
- The app **always sends every key of the sub-object**, using JSON `null` for values the user did not change. A server must treat `null` as "leave unchanged". **[APP][INF]**
- `side` is `"Left"` or `"Right"`. What a single-zone garden sends is unknown (possibly null). **[INF]**
- Where each setting lives:
  - Light on/off, dimming, schedule, sunrise/sunset ramp, vacation mode: the `light` object.
  - Pump on/off, schedule, pump test (`performTest`), drain, low-water safety (`pumpSafetyMode`): the `pump` object.
  - Plant-food timer: `nutrition.cycle` (days; quick plant uses 28), `nutrition.reminder`, `nutrition.reminderFlag`.
  - Audio alert: `alarm.enabled`, `alarm.cycle`.
- The app has no call that starts or checks a garden firmware update.

### Claiming a garden

The garden shows a scan code on its touchscreen (Wi-Fi options, scan code). The user scans it or types it. The app posts it unchanged:

```
POST v1/devices
{"deviceID": "<16 hex characters>", "deviceModel": "BountyElite", "metadata": {"name": "Kitchen"}}
-> {"macAddress": "AA:BB:CC:DD:EE:FF"}
```

The code format, from the old app, is 16 hex characters: the literal `6272` followed by the 12 hex digits of the MAC. The MAC is then written with `:` after every 2 characters. For example `6272AABBCCDDEEFF` becomes `AA:BB:CC:DD:EE:FF`. The server parses this; the new app does no substring handling. The server also needs to know whether the garden is online (the old API returned code `-1` for offline).

### Other endpoints (not garden control)

| Method and path | Body or query | Response |
|---|---|---|
| `POST v1/images` | multipart `{type: "DeviceImage", file: jpeg}` | `{"id"}` |
| `GET v1/images/{id}` | | `{"url"}` |
| `GET v1/images?limit=15&page=N` | | `{"message", "data": [{"id","fileSize","type","macAddress","createDate","deleteDate"}]}` |
| `DELETE v1/images/{id}` | | ok |
| `GET v1/journal/{deviceId}` | `page`, `limit`, `side` | list of journal entries |
| `POST v1/journal/{deviceId}` | `{"title", "message", "side", "photoId"}` | ok |
| `PUT v1/journal/{deviceId}/{entryId}` | `{"title", "message", "photoId"}` | ok |
| `DELETE v1/journal/{deviceId}/{entryId}` | | ok |
| `GET v1/content?contentType=guide&limit=&skip=` | | `{"items": [...]}` (guides) |
| `POST v1/mobile-devices` | `{"registrationToken", "type", "model"}` | ok |
| `DELETE v1/mobile-devices/{id}` | | ok |
| `POST v1/contact-us` | contact form fields | ok |

Journal entry fields: `createDate, id, macAddress, side, type, updateDate, deletedDate, description, imageId, quickPlantType, title, value, oldValue`. Entry `type` values: `LightScheduleUpdated`, `LightOnDurationUpdated`, `LightIntensityUpdated`, `SunriseSettingOnUpdated`, `SunriseSettingOffUpdated`, `SunsetSettingOnUpdated`, `SunsetSettingOffUpdated`, `SunriseDurationUpdated`, `SunsetDurationUpdated`, `PlantFoodCycleUpdated`, `DaysLeftinCurrentCycleUpdated`, `UserJournalEntry`, `QuickPlant`, `PowerOutage`, `PlantFoodAdded`, `SunriseSunsetSettingUpdated`, `PumpCycleUpdated`, `Other`. The service appears to add an automatic entry whenever a setting changes or power returns. **[INF]**

### Live state (Firestore)

The app loads the device list over REST and then listens to a Firestore collection to keep it fresh. **[APP]**

- Path: `ais-aerogarden-users/{userId}/devices` (the user id is the Firebase uid minted by the vendor's backend).
- Each document decodes with the same model as one element of `GET v1/devices`.
- Commands never go through Firestore; they use the REST `PUT` calls above.
- The garden itself most likely does not talk to Firestore; the backend mirrors telemetry into it. **[INF]**

### Observed behaviour of the hosts

Observed with unauthenticated requests on 2026-11-22:

| Request | Result |
|---|---|
| `GET https://app5.aerogarden.com/` | 200, an HTML "Link Account" page |
| `GET https://app5.aerogarden.com/v1/devices` (no token) | 401 `{"message":"Missing access token","error":"Unauthorized","statusCode":401}` |
| `GET http://app1.aerogarden.com/` (plain HTTP, port 80) | 200, same HTML page |
| `GET https://app3.aerogarden.com:8443/` | 200, same HTML page |
| `GET https://app4.aerogarden.com/` | 200 `text/plain`, a Cloudflare Worker status line |
| DNS | `app1`, `app3`, `app4`, `app5`, `app5-rc`, `app5-dev` resolve to Cloudflare addresses; `app2`, `ws`, `mqtt`, `api` do not resolve |

The `app1`, `app3` and `app5` hosts appear to be fronted by one Express/Node server. **[INF]**

---

## Device state model

One garden is represented by this object (the element of `GET v1/devices` and of a Firestore device document). **[APP]**

Top level fields: `macAddress, model, side, isOnline, alarm, clock, light, metadata, network, nutrition, plant, pump, version`.

| Object | Fields (type) |
|---|---|
| top level | `macAddress` string, `model` ApiModel, `side` ApiSide, `isOnline` bool |
| `alarm` | `enabled` bool, `status` bool, `cycle` string |
| `clock` | `clock` string, `timezone` int |
| `light` | `status` bool, `cycle` string, `dimming` int, `sunrise` int, `sunset` int, `sunriseSunsetEnabled` bool, `vacationModeEnabled` bool |
| `metadata` | all strings: `name, description, imageUrl, createdAt, updatedAt, pairedDate` |
| `network` | all strings: `ssid, deviceIpAddress, serverIpAddress, routerMacAddress, routerIpAddress` |
| `nutrition` | `cycle` int, `reminder` int, `reminderFlag` bool, `shortage` bool |
| `plant` | `plantType` enum, `totalDaysUntilHarvest` int, `daysPlanted` int |
| `pump` | `status` bool, `cycle` string, `waterLevel` enum, `shortage` bool, `shortageReminder` bool, `pumpSafetyMode` bool, `drain` bool |
| `version` | `swVersion, hwVersion, bwVersion` (strings) |

Not present in the model, so the cloud cannot show them: water temperature, humidity, light-hours counter, pump run counters.

The `network` object shows that the garden reports its SSID, LAN address and router details upward. `serverIpAddress` may identify the server the garden is connected to. **[INF]**

### Enums (wire strings)

- **ApiModel**: `Unknown, LegacyBounty, LegacyHarvest, LegacyFarm, LegacyFarmSmall, Bounty, BountyElite, Farm24, Farm12, TabletopGrowlight, StemGrowLight, TrioGrowLight`. A Bounty Elite is `BountyElite`.
- **App device type to ApiModel**: stem to `StemGrowLight`; tabletop to `TabletopGrowlight`; trio to `TrioGrowLight`; bounty to `Bounty`; bountyElite to `BountyElite`; bountyClassic to `LegacyBounty`; farm12 and farm12xl to `Farm12`; farm24basic, farm24plus, farm24xl to `Farm24`; farmClassic to `LegacyFarm`; farmPlus to `LegacyFarmSmall`; harvestClassic to `LegacyHarvest`.
- **ApiSide**: `Left`, `Right`.
- **ApiWaterLevel**: `Low`, `Medium`, `High`.
- **ApiPlantType**: `Herbs, Tomatoes, Lettuce, Peppers, Flowers, SeedStarter, GrowBowl, Custom, MicroGreens`. The app's quick-plant presets carry pump minutes on/off: Herbs, Tomatoes, Lettuce, Peppers, Flowers and SeedStarter use 60/660 (a 12-hour cycle); GrowBowl uses 2/500; MicroGreens and Custom use 5/55. **[INF]**
- **Provisioning type**: Wi-Fi for the Bounty Elite and Farms; Bluetooth for the Stem, Tabletop and Trio grow lights.

### Restore-defaults values

What the app sends for "restore defaults" on a Wi-Fi garden: light status true, on 16:00, off 22:00, `temporaryStatus` false, `dimming` 100, `sunrise` 60, `sunset` 60, `sunriseSunsetEnabled` false, `vacationModeEnabled` false; pump status true, 10 minutes on, 50 minutes off, `performTest` true, `pumpSafetyMode` true, `shortageReminder` true, `drain` true. Then the clock is synced. The 60/60 values look like ramp minutes and `dimming` appears to be 0-100. **[INF]**

---

## String encodings

These matter most for any integration, because the formats differ from the old API.

### Light cycle

`light.cycle` is 8 **decimal** digits, `HHMMHHMM`: on-hour, on-minute, off-hour, off-minute (clock times). Default `00000000`.

- `07301830` means on at 07:30, off at 18:30.
- Decode: `int(s[0:2])`, `int(s[2:4])`, `int(s[4:6])`, `int(s[6:8])`.
- Encode: each value zero-padded to 2 digits, on pair first.
- The schedule editor passes the "light on" time first, so despite the parameter names in the app code, the first pair is the on time.
- Proven in link B (`plantStatus.lightCycle`, hex `onHH onMM offHH offMM`, matching live garden touchscreen `08:00 – 18:30`). In the phone REST quick-plant preset (`light.cycle`), `<X><Y>0000` still leaves `0000` unconfirmed; see [resolved & open questions](#resolved--open-questions).

### Pump cycle

`pump.cycle` is 6 **decimal** digits, `{minutesOn:03}{minutesOff:03}`. Default `000000`.

- `010050` means 10 minutes on, 50 minutes off.
- Decode: `substring(0,3)` and `substring(3)`.

### Clock

- `clock.clock` is the local time formatted `HHmmss` (for example `183045`).
- `clock.timezone` is the local UTC offset in whole hours, truncated.

### Old API encodings (for comparison)

The old API used **hex** pairs: `lightCycle` is 8 hex characters `onHH onMM offHH offMM` where each pair is one hex byte (07:30 to 18:30 is `071E121E`); `pumpCycle` is two 4-hex-digit values; `clock` is hex with the first 4 characters as `HHMM`.

---

## Garden-to-cloud connection

This is link B. The garden does not use the phone app's REST API. Its connection behaviour, **[OBS]** on the owner's network:

| Property | Value |
|---|---|
| Hostname | `app5.aerogarden.com` |
| Port | 8443 |
| Transport | TLS |
| CA certificate | The garden fetches a CA certificate over **plain HTTP** (port 80) |
| Heartbeat | Every 2 seconds |
| Reconnect | Automatic after the connection drops |

What this means for a local server:

- DNS for `app5.aerogarden.com`, as seen by the garden, must resolve to the local server (or a port-80 CA responder that redirects `websocketHost`/`websocketPort` to Home Assistant or a bridge).
- The local server answers plain HTTP on port 80 for `/api/Admin/GetCA` and `/api/Admin/GetFile` (returning the CA wrapped in the 32-byte `intretech_crc32` container) and accepts `TLSv1.2` (`AES128-SHA`) RFC 6455 WebSocket connections on `websocketPort` (`8443` by default) with a server certificate chaining to that CA.
- Both the downloaded CA and the `GetCA` endpoint (`websocketHost`/`websocketPort`) are stored **only in volatile RAM** on the MediaTek MT7682 Wi-Fi module, fetched once per boot (`0x14247ef0` latch in `KFW-V0.47`). **[OBS][FW]**

Additional observations on link B and port 8443 **[OBS]**:

- **Live cloud port 8443 server banner:** An HTTPS `GET /` request to `app5.aerogarden.com:8443` returns an Express HTTP response (`x-powered-by: Express`).
- **Offline connectivity dependency:** Temporarily blocking internet access for only the garden while keeping it associated on Wi-Fi causes the official phone app to report the garden as "not connected". Restoring internet access brings the garden back online in the app almost immediately, confirming that online status in the official app depends on the garden maintaining link B to the cloud service.

Now fully decoded from live passthrough captures (`phase 1b`) and read-only disassembly/decompilation of `AeroGarden_KFW-V0.47.bin` (`[FW]` — see subsections below). **[OBS][FW]**

---
## CA trust file format and Phase 1 results

**[OBS]** During Phase 1a, a local bridge was stood up on the owner's LAN: a local DNS record pointed
`app5.aerogarden.com` at it, it answered the CA request on port 80, and it
accepted TLS on port 8443 with a self-signed CA and a matching server
certificate. The garden reached the bridge and fetched the CA, accepted the
original vendor CA bytes served back verbatim, and rejected a replacement CA
whose header fields were copied without recomputation. That confirmed the DNS
setup, the HTTP exchange, and the response shape were all correct, leaving only
the 32-byte container header checksum to be resolved.

### The CA file uses a shared 32-byte container header

`GET /api/Admin/GetCA?aioGuid=<MAC>&fwModule=kfw` returns the JSON described
above, pointing at `GET /api/Admin/GetFile?fileName=CA-KFW-2041-DIGI-G2.bin`.
That file is **not** a bare PEM. It is a 32-byte binary header followed by the
PEM certificate (DigiCert Global Root G2):

| Offset | Bytes (kfw sample) | Meaning |
|---|---|---|
| 0-3   | `24 05 00 00` | u32 little-endian = 1316, the PEM payload length |
| 4-7   | `fe ca 58 03` | Field A: `intretech_crc32(body)` (`0x0358cafe`) |
| 8-11  | `4b 46 57 00` | ASCII `KFW\0`, the module name (matches `fwModule=`) |
| 12-15 | `32 30 34 31` | ASCII `2041`, the version (matches `versionName` `CA-V2041`) |
| 16-19 | `8e 5d 98 00` | Field B: `intretech_crc32(hdr[0:16])` (`0x00985d8e`) |
| 20-31 | `00 …`        | zero padding |

Total file size is 1348 bytes (32 + 1316), matching `pkgSize` in the JSON.

Comparing `CA-KFW-2041-DIGI-G2.bin`, `CA-MFW-2041-DIGI-G2.bin`, and the bundled
BLE grow-light firmware image `assets/AeroGarden_HW-V9.0_SW-V0.02.bin` from the
legacy Android app (`com.intretech.bounty` 1.6.16; 49,056 bytes = 32 + 49,024 /
`0xBF80`) shows all three Intretech binaries share the same 32-byte header
convention:

- `[0:4]` `u32 LE`: body length in bytes
- `[4:8]` `u32 LE`: Field A = `intretech_crc32(body)`
- `[8:16]` (CA files: `KFW\0` + `2041` or `MFW\0` + `2041`) or `[8:24]` (BLE firmware: `HW-V9.00SW-V0.02`): ASCII metadata
- `[16:20]` (CA files) or `[24:28]` (BLE firmware) `u32 LE`: Field B = `intretech_crc32(header_bytes_preceding_field_B)` (`hdr[0:16]` for CA files; `hdr[0:24]` for BLE firmware)
- Remaining bytes through offset 31: zero padding

### The header checksum algorithm (`intretech_crc32`)

Both Field A and Field B use a bit-by-bit right-shifting (LSB-first) CRC-32
with `init = 0`, `xorout = 0`, and the **unreflected** IEEE 802.3 polynomial
`0x04C11DB7` (rather than the standard reflected polynomial `0xEDB88320`):

```python
def intretech_crc32(data: bytes) -> int:
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            if crc & 1:
                crc = (crc >> 1) ^ 0x04C11DB7
            else:
                crc >>= 1
    return crc
```

Because `0x04C11DB7` has its highest set bit at bit 26 and the loop only shifts
right, bits 27-31 of every computed value are always zero (`< 0x08000000`),
which explains why standard CRC-32 sweeps missed it.

Verified across all five header checksums in the three binaries:

| File | Field | Input slice | Expected (u32 LE) | `intretech_crc32` |
|---|---|---|---|---|
| `CA-KFW-2041-DIGI-G2.bin` | Field A (`[4:8]`) | 1,316-byte PEM body | `0x0358cafe` (`fe ca 58 03`) | `0x0358cafe` (exact) |
| `CA-KFW-2041-DIGI-G2.bin` | Field B (`[16:20]`) | `hdr[0:16]` (`KFW\0` + `2041`) | `0x00985d8e` (`8e 5d 98 00`) | `0x00985d8e` (exact) |
| `CA-MFW-2041-DIGI-G2.bin` | Field B (`[16:20]`) | `hdr[0:16]` (`MFW\0` + `2041`) | `0x04da4ee4` (`e4 4e da 04`) | `0x04da4ee4` (exact) |
| `AeroGarden_HW-V9.0_SW-V0.02.bin` | Field A (`[4:8]`) | 49,024-byte 8051 binary | `0x037e0221` (`21 02 7e 03`) | `0x037e0221` (exact) |
| `AeroGarden_HW-V9.0_SW-V0.02.bin` | Field B (`[24:28]`) | `hdr[0:24]` (`HW-V9.00SW-V0.02`) | `0x034f78fb` (`fb 78 4f 03`) | `0x034f78fb` (exact) |

The two official apps do **not** compute this header. Static analysis of the
legacy app's grow-light updater shows it reads the 32-byte header and forwards
it unchanged, and uses one-byte sums only for its own Bluetooth framing. The
header is produced server-side and verified by the device firmware. **[APP]**

### Certificate compatibility and reversibility notes

Inspection of the vendor `CA-KFW-2041-DIGI-G2.bin` PEM payload and the live
`app5.aerogarden.com:8443` server certificate shows the following properties to
match when generating local certificates for the bridge:

- **CA PEM (`CA-KFW-2041-DIGI-G2.bin`):** 1,316 bytes, CRLF (`\r\n`) line
  endings, RSA-2048, SHA-256, validity `2013-08-01` to `2038-01-15`,
  `BasicConstraints(ca=True, path_length=None)`, `KeyUsage(digital_signature,
  key_cert_sign, crl_sign)`, and `SubjectKeyIdentifier`. Local CA PEMs should
  stay at or under 1,316 bytes, preserve `\r\n` line endings, and use a
  backdated `not_valid_before` (for example `2015-01-01` to `2038-01-15`) so an
  unsynced device real-time clock will not reject the certificate.
- **Server certificate (`app5.aerogarden.com:8443`):** RSA-2048, SHA-256,
  `CN=*.aerogarden.com`, `SAN=*.aerogarden.com`, `BasicConstraints(ca=False)`,
  `KeyUsage(digital_signature, key_encipherment)` (required for RSA key
  exchange), `ExtendedKeyUsage(serverAuth, clientAuth)`,
  `SubjectKeyIdentifier`, and `AuthorityKeyIdentifier`. Local server
  certificates should carry `CN=app5.aerogarden.com`, SAN entries for
  `app5.aerogarden.com` and `*.aerogarden.com`, `BasicConstraints(ca=False)`,
  `KeyUsage(digital_signature=True, key_encipherment=True)`,
  `ExtendedKeyUsage(serverAuth)`, `SubjectKeyIdentifier`,
  `AuthorityKeyIdentifier`, and a backdated `not_valid_before`.
- **Reversibility & volatile RAM storage (`versionCode`):** Production `GetCA` returns
  `versionCode: 300000` (`CA-V2041`). Static analysis of `AeroGarden_KFW-V0.47.bin`
  (`FUN_08045aa8` / `FUN_08045f80`) confirms the downloaded CA certificate and
  parsed `GetCA` metadata (`websocketHost`, `websocketPort`, `versionCode`) are
  stored **only in volatile BSS RAM**, fetched once per boot, and never written to
  NVDM or flash. Removing the local DNS rule and power-cycling the garden
  immediately restores factory DigiCert G2 trust; keeping a copy of DigiCert Global
  Root G2 re-packaged at a higher `versionCode` also enables an instant in-memory
  revert without unplugging if the session already ran `GetCA`. **[OBS][FW]**

### Firmware discovery and container format (`command: 6` + `GetFile`)

The touchscreen `Settings → Wi-Fi → Software Update` (and automatic connect-time check) queries firmware over the TLS WebSocket (`command: 6`) across three module names: `Formal` (`SW-*`, main controller MCU), `Tudan` (`TU-*`, touchscreen UI assets), and `Kfw` (`KFW-*`, Wi-Fi SoC). When `fw_url` is empty, nothing downloads; when populated on `app5.aerogarden.com`, it points to `/api/Admin/GetFile?fileName=...` (`kfw` and `sw`/`tu` OTA images share the HTTP `GetFile` endpoint alongside `CA-*` trust packages). **[OBS][FW]**

Static analysis of `AeroGarden_KFW-V0.47.bin` (351,523 bytes; MediaTek `mt7682_hdk`, `IoT_SDK_for_WiFi_V4.12.1`, built `2024/03/26`) shows the MediaTek FOTA image layout: **[FW]**

| Offset | Length | Contents |
|---|---|---|
| `0x0000` | 136 B (`0x88`) | MediaTek `MMM\0` FOTA header (version `1`, header size `0x9C`, flash load address `0x08012000`, compressed size `0x00055C73` / `351,347` B, uncompressed target `0x00086000`) |
| `0x0088` | 20 B (`0x14`) | SHA-1 digest of the preceding header bytes (`raw[0x00:0x88]`) |
| `0x009C` | 351,347 B | Standard unencrypted LZMA stream (`5d 00 40 00 ...`), decompressing to 548,160 B raw ARM Cortex-M4 Thumb-2 code + `.rodata` + `.data` init image |
| `0x55D0F` | 20 B (`0x14`) | Trailing SHA-1 digest of the compressed LZMA payload (`raw[0x9C:-20]`) |

Decompilation of the OTA downloader (`FUN_08045400`), FOTA trigger (`FUN_08042d60`), and UART chunk sender (`FUN_080453cc` / `FUN_080452c4`) confirms how all three OTA targets behave: **[FW]**

- **Single-slot MT7682 FOTA (no A/B rollback):** `Kfw` images are written to a staging buffer at flash offset `0x98000` (max `0x96000` / 600 KiB), then `fota_trigger_update` erases `0xEE000`, writes trigger magic `0x004D4D4D` at `0xEEE00`, and reboots (`0x41`). The bootloader decompresses the LZMA payload in place over the single active CM4 slot (`0x12000–0x98000`, 536 KiB). Integrity is checked by the two SHA-1 digests (no cryptographic signature), and there is no automatic fallback slot if a flashed Wi-Fi image fails to boot or connect.
- **`SW` and `TU` passthrough streaming:** `Tudan` UI assets and `Formal` (`SW`) MCU firmware are **not** inside `KFW`. The Wi-Fi chip buffers downloads in `0x98000` (up to `0x96000` bytes per batch) and streams unmodified 1 KB chunks over UART1 (`0x1c` for `SW`, `0x2c` for `TU`), each prefixed with `[chunk_index (u16), total_chunks (u16)]`, performing no payload validation of its own. Because `command: 6` returns `fw_url: ""` for `Formal` and `Tudan` on live units, `SW`/`TU` binaries were not available from the cloud endpoint. **[OBS][FW]**

### The connection is TLS regardless of the port (no downgrade)

The `GetCA` response (plain HTTP, configured by the local server) dictates
`websocketHost` and `websocketPort`. A test served the garden the accepted
vendor CA and set `websocketPort` to a plain, non-TLS port with a byte logger.
The garden **obeyed the redirect** — it connected to the named port — but it
still opened a **TLS ClientHello** there (`16 03 01 …`, offering the RSA
key-exchange ciphers seen in the original capture). So the garden chooses TLS
from firmware, not from the port number; pointing it at a plain port does not
downgrade it. The `GetCA` response specifies where the garden connects, and now—with
`intretech_crc32` solved—the bridge can package its own CA certificate for the
port 8443 TLS handshake. **[OBS]**

### Garden-to-cloud WebSocket application protocol (decoded)

#### 1. HTTP bootstrap (`GetCA` / `GetFile`) and volatile RAM storage

On each boot, the Wi-Fi module requests `GET http://app5.aerogarden.com/api/Admin/GetCA?aioGuid=<UPPER_MAC>&fwModule=kfw` (URL hardcoded in flash `.rodata`; no NVDM override exists for the bootstrap host). Decompilation of `AeroGarden_KFW-V0.47.bin` (`FUN_08045aa8`, `FUN_08044ca8`, `FUN_08045f80`, `FUN_08046014`) establishes: **[OBS][FW]**

- A one-per-boot RAM latch (`0x14247ef0`) ensures `GetCA` runs once per power cycle.
- Parsed metadata (`versionName`, `fw_url`, `websocketHost` defaulting to `app4.aerogarden.com`, `websocketPort` defaulting to `8443`, `pkgSize`, `deviceTypeValue`, `bwVersion`) and the downloaded CA container (`+0x20` PEM body) are held **only in volatile BSS RAM** — never written to flash or NVDM.
- `GetFile` download runs when no valid RAM CA exists yet or when the incoming `[12:16]` version bytes in the 32-byte header exceed the current RAM header.

#### 2. WebSocket transport and command frame overview

Once the `websocketPort` (`8443`) `TLSv1.2` handshake completes (cipher suite `AES128-SHA` / RSA key exchange), the garden upgrades to RFC 6455 WebSocket (`GET / HTTP/1.1`, `x-ais-aerogarden:1`, `Sec-WebSocket-Protocol: chat`) and frames JSON objects between `&*#S#*&` and `&*#E#*&` (outbound garden text frames prepend `"MAC "` on commands `1` and `5`, and `"PULL "` on commands `2`, `3`, `6`, `7`). RFC 6455 Ping (`0x89`) / Pong (`0x8A`) runs every 2 seconds, plus JSON `command: 5` heartbeats roughly every 45 seconds. **[OBS][FW]**

| `command` | Direction | Purpose & key fields |
|---|---|---|
| `0` | S → G | Initial connection greeting (`{"command":0}`) |
| `1` | G ↔ S | Authentication: G sends `airGuid`, `routerMac`, `devRouterIP`; S replies `"result":"authentication_right!"` (MAC-only; no shared secret or token) |
| `2` | G → S | Session init pull after connect (`routerMac`, `devRouterIP`) |
| `2` | S → G | Control push: `{"command":2,"updateDate":"...","airGuid":"...","result":{"plantConfig":{"airGuid":"...","configID":1,"chooseGarden":0,...}}}` -> G replies UART ack |
| `3` | G ↔ S | Live telemetry push every ~5 s (and immediately after control changes): `pullData.plantStatus` (32 fields); S acknowledges with `{"command":3}` |
| `4` | S → G | Farm motorized trellis lift: `result.plantConfig` with `chooseGarden`, `upCtl`, `downCtl` (packed into UART `0x3d`) |
| `5` | G ↔ S | 45 s application heartbeat: S replies `"result":{"message":"airGuid_heartbeat"}` |
| `6` | G ↔ S | Firmware check for `Kfw`/`TestKfw`, `Formal`/`TestFormal`, `Tudan`/`TestTudan`; S replies `versionName`, `versionCode`, `fw_url`, `pkgSize`, `deviceTypeValue`, `bwVersion` |
| `7` | G ↔ S | Touchscreen pairing/unpair request (`option`) and server `deviceID`/`option` completion ack (`3` / `-3` → UART `0x36`, `4` → UART `0x3b`) |

#### 3. Complete `plantStatus` schema (`command: 3`, 32 fields)

`FUN_080441b4` emits these exact keys inside `pullData.plantStatus`: **[OBS][FW]**

| Field | Wire type / encoding | Meaning |
|---|---|---|
| `lightStat` | int (`0`/`1`) | Grow light state (`1` = on, `0` = off) |
| `lightDimming` | int (`0..100`) | LED brightness percentage |
| `lightCycle` | 8 hex chars `onHH onMM offHH offMM` | Daily schedule (`0800121e` = `08:00`–`18:30`) |
| `sunFunStatus` | int (`0`/`1`) | Sunrise & sunset feature enabled |
| `sunRise` | int (minutes) | Sunrise ramp duration |
| `sunSet` | int (minutes) | Sunset ramp duration |
| `vacationMode` | int (`0`/`1`) | Vacation mode enabled |
| `pumpStat` | int (`0`/`1`) | Pump actively running (`1` = running, `0` = standby) |
| `pumpCycle` | 8 hex chars `{on:04x}{off:04x}` | Pump cycle (`00050019` = `5` min on / `25` min off) |
| `pumpLevel` | int (`0`/`1`) | Water float level (`1` = OK, `0` = low) |
| `pumpAlarmFlag` | int (`0`/`1`) | Low-water alarm active |
| `pumpRemind4Hour` | int (`0`/`1`) | 4-hour low-water alarm snooze active |
| `pumpHydro` | int (`0`/`1`) | Hydro mode indicator (read-only status) |
| `pumpSafetyMode` | int (`0`/`1`) | Pump safety mode status (hardcoded `0` in `FUN_080441b4`) |
| `pumpSafeyAlarmFlag` | int (`0`/`1`) | Vendor typo (`Safey`); hardcoded `0` in `FUN_080441b4` |
| `plantedType` | int (`0..8`) | `0` Herbs, `1` Tomatoes, `2` Lettuce, `3` Peppers, `4` Flowers, `5` Seed Starter, `6` Grow Bowl, `7` Custom, `8` Microgreens |
| `plantedDay` | int | Days since planting |
| `nutriCycle` | int (days) | Nutrient reminder interval (e.g. `14` or `28`) |
| `nutriRemindDay` | int (days) | Days left until next feeding |
| `nutriStatus` | int | Nutrient reminder status (`1` normal / `2` reset countdown) |
| `nutriAlarmFlag` | int (`0`/`1`) | Nutrient alarm active |
| `nutriStatusFlag` | int (`0`/`1`) | Nutrient alert flag |
| `audioAlarmStat` | int (`0`/`1`) | Audio alerts enabled |
| `audioAlarmCycleSet` | int (`0`/`1`) | Audio alert active window configured |
| `audioAlarmCycle` | 8 hex chars `startHH startMM endHH endMM` | Audio alert window (`08001400` = `08:00`–`20:00`) |
| `alarmAllow` | int (`0`/`1`) | Whether audio alerts are allowed at current time |
| `clock` | 6 hex chars `HHMMSS` | Garden local RTC time (`051524` = `05:15:24`) |
| `chooseGarden` | int (`0`/`1`) | Zone index (`0` = single / Left, `1` = Right on Farm) |
| `swVersion` | string | Wi-Fi firmware tag (`"KFW-V0.47"`) |
| `hwVersion` | string | Main MCU firmware tag (`"SW-V1.02"`) |
| `bwVersion` | string | Hardware revision tag (`"HW-V6.0"`) |
| `bwConnectedSsid` | string | Associated Wi-Fi SSID |

#### 4. `plantConfig` control keys and MCU packing quirks (`command: 2`)

Decompilation of `FUN_08044884` (JSON parser) and `FUN_08046468` (UART `0x13` packer) exposes all 22 parsed `plantConfig` keys and their exact rules: **[OBS][FW]**

- **Grow light:** `{"lightDimming": 0}` turns the light off. Turning on / dimming sends `{"lightCycle": "<8-hex>", "lightTemp": 1, "lightDimming": 1..100}` (`lightTemp` sets the temporary/manual override bit).
- **Pump test:** `{"pumpTest": 1}` starts a test run; a test run lasts about 60 s and sending `pumpTest: 1` again restarts that timer. `{"pumpCycle": "<8-hex>"}` updates the on/off schedule; it does **not** end a running test run, whether resent unchanged or changed (live on `SW-V1.02`, 2026-12-14 and the 2026-12-06 vendor-app capture). No parsed key turns the pump off immediately. `{"pumpRemind4Hour": 1}` snoozes low-water alerts for 4 hours. `pumpDrain` / `pumpDrainState` control drain pump on hardware that supports it. (`pumpSafetyMode` and `pumpHydro` are **ignored** in `plantConfig`.)
- **Sunrise & Sunset (important quirks):**
  - `FUN_08044884` only sets the internal change bit (`sunRiseSetStatusChange = 1`) when **both** `sunRise` AND `sunSet` are present in the same `plantConfig` payload. Sending only one is silently ignored by the MCU.
  - Live testing on `SW-V1.02` confirms `sunFunSwitch: 1` acts as a **momentary toggle trigger** (flipping `sunFunStatus` `0↔1`), NOT an absolute boolean! Sending `sunFunSwitch: 0` leaves `sunFunStatus` unchanged while updating `sunRise` + `sunSet`.
- **Audio alerts:** `FUN_08046468` unconditionally overwrites `audioAlarmStat`, `audioAlarmCycleSet`, and `audioAlarmCycle` together in UART frame `0x13` — always include all three keys or omitted fields zero out.
- **Nutrients, crop & clock:** `plantedType`, `plantedDay`, `nutriCycle`, `nutriRemindDay`, `clock` (`HHMMSS`), and `nutriStatus` (`2` resets countdown to `nutriCycle`; `nutriStatusFlag` is ignored in `plantConfig`).
- **Farm lift (`command: 4`):** `FUN_08044b0c` + `FUN_080466d4` parse `chooseGarden`, `upCtl`, `downCtl` into UART `0x3d`.

### MediaTek MT7682 Wi-Fi ↔ Main MCU UART Protocol & NVDM

Decompilation of `AeroGarden_KFW-V0.47.bin` (`FUN_08044ef0`, `FUN_080471b4`, `FUN_080473bc`) confirms the MT7682 Wi-Fi SoC speaks a `0xC5`-framed binary protocol over UART1 to the main controller MCU (`SW`), with **no touchscreen UI drawing commands** exposed on the Wi-Fi chip: **[FW]**

| UART Cmd | Direction | Meaning |
|---|---|---|
| `0x01` / `0x02` | Wi-Fi ↔ MCU | Device version/type handshake (`SW`, `TU`, `HW`) -> `DEV_INFO_ack` |
| `0x04` / `0x05` / `0x07` | Wi-Fi ↔ MCU | Status & periodic telemetry polling |
| `0x0d` | Wi-Fi → MCU | Network/WebSocket icon state (`0` disconnected, `2` Wi-Fi only, `3` WS connected) |
| `0x13` | Wi-Fi → MCU | 33-byte packed `plantConfig` control frame (`FUN_08046468`) |
| `0x18` / `0x17` | MCU ↔ Wi-Fi | Legacy AWS HTTP `GetServiceDateTime` (`ec2-54-86-39-88.compute-1.amazonaws.com:8080`) RTC sync |
| `0x19` / `0x1c` / `0x2c` | Wi-Fi → MCU | OTA trigger & 1 KB chunk streaming for `SW` (`0x1c`) and `TU` (`0x2c`) |
| `0x20` / `0x22` / `0x26..0x29` | Wi-Fi ↔ MCU | Wi-Fi SSID scan, SoftAP credential persistence, RSSI/SSID/MAC queries |
| `0x36` / `0x3b` | Wi-Fi → MCU | Pairing / unpair status notification (`command: 7`) |
| `0x3d` | Wi-Fi → MCU | Farm trellis motor jog (`command: 4` or LAN port `8080`) |
| `0x41` | Wi-Fi → MCU | Wi-Fi subsystem reboot |

Every NVDM key in `AeroGarden_KFW` (`STA/MacAddr`, `AP/MacAddr`, `STA/WIFI_SSID`, `STA/WIFI_KEY`, `AP/Wifi_Mode_AP`, `common/syslog_filters`) stores only Wi-Fi/MAC/logging config — no cloud hostname or CA certificate key exists in NVDM. Physical UART debug console (`minicliEntry`) exposes engineering commands (`mac_rw`, `wlan_get_rssi`, `soft_firmware`, `light_switch`, `pump_switch`, `send_ws_queue_test1`). Decompilation of `pump_switch` (`FUN_08047fec`) confirms it is **not** a hidden direct pump on/off command: it emits a standard UART `0x13` frame with the `pumpCycle` change bit (`0x04`), setting `pumpCycle` to `00010000` (`ON`) or `00000001` (`OFF`). **[FW]**

### Observed unit

One Bounty Elite, touchscreen `Settings → Garden Status` version
`KFW-V0.47 / SW-V1.02`. `Settings → Wi-Fi` menu options: Connect to Wi-Fi, Scan
Code, Software Update, Unpair Garden, Troubleshooting, Disable WiFi. **[OBS]**


## LAN TCP port 8080

The only live LAN control path in the new app is the light lift of Farm-series gardens. **[APP]**

### Frame format

```
C5 | len | cmdHi cmdLo | plen | hdrChk | payload... | pChk
```

| Field | Meaning |
|---|---|
| `C5` | start byte |
| `len` | total frame length minus 1 |
| `cmdHi cmdLo` | 16-bit command id, big endian |
| `plen` | payload length |
| `hdrChk` | `(-(C5 + len + cmdHi + cmdLo + plen)) & 0xFF` |
| `payload` | `plen` bytes |
| `pChk` | `(-sum(payload)) & 0xFF` |

### Known commands

| Command | Frame | Notes |
|---|---|---|
| `0x003D` lift, side 0 up | `C5 08 00 3D 02 F4 00 01 FF` | payload = (side, direction); direction 1 up, 2 down |
| `0x003D` lift, side 0 down | `C5 08 00 3D 02 F4 00 02 FE` | |
| `0x003D` lift, side 1 up | `C5 08 00 3D 02 F4 01 01 FE` | |
| `0x003D` lift, side 1 down | `C5 08 00 3D 02 F4 01 02 FD` | |
| `0x00FF` disconnect | | Disconnect command id; in practice **closing the TCP socket is what stops the lift** (press-and-hold) |

Usage by the app: open a TCP connection to the garden's LAN address (taken from the cloud state `network.deviceIpAddress`, 5 second connect timeout), write the frame, and close the socket to stop. A connect-then-disconnect is also used as a reachability probe.

Only the seven Farm models use this in the app. The Bounty, Bounty Elite, Bounty Classic and Harvest do not. On a Bounty Elite, port 8080 (`farmSocketServerEntry` in `KFW-V0.47`, `FUN_0804766c`) **does accept a TCP connection** in STA mode, but it only decodes command `0x3d` (motorized trellis lift) and automatically sends a stop frame (`0`) on idle timeout (500 ms) or disconnect — returning no reply to the client and exposing no other local STA control API. **[OBS][FW]**

---

## Wi-Fi provisioning (SoftAP)

Older models (Harvest family) are provisioned by the phone app joining the garden's own access point. Bounty and Farm models are provisioned on the touchscreen instead (see [Claiming a garden](#claiming-a-garden)).

Hold OK for 3-5 seconds on the garden to raise an open access point named `Harvest...<last 4 MAC hex digits>`. The app joins it without a password. The garden's address is `192.168.10.1`. Hotspot discovery matches SSIDs that start with `Harvest` or contain `MTK`. **[APP]**

### Marvell variant (HTTP)

```
POST http://192.168.10.1/sys/network
Content-Type: application/json

{"ssid": "ExampleNetwork", "security": 4, "channel": 0, "key": "example-password", "ip": 1}
```

- `security`: WPA2 = 4, WPA = 3, WEP = 1, anything else = 0.
- Success when the response body contains `success`.
- The new app sends a reduced body `{"ssid","security","key"}`.
- Unused helper in the old app: `GET http://192.168.10.1/sys/` returns `connection.station.{configured,status}`.

### MediaTek variant (TCP, SSID contains `MTK`)

Open TCP to `192.168.10.1:8080` and send ASCII text:

```
ssid,password,5,,1
```

A reply of `1` means success. The old app uses a 10 second timeout, 5 retries with 3 seconds between them, and a 128-byte read every 50 ms.

---

## Old cloud API

Used by the old app (`com.intretech.bounty`) and by every community Home Assistant integration. Since the new backend launched in 2024-06 it reportedly returns stale data. **[APP]**

- Hosts seen: `https://app3.aerogarden.com:8443` (the old app's host), `https://app4.aerogarden.com`, and older hard-coded addresses.
- All requests are `POST` with `Content-Type: application/x-www-form-urlencoded`. There is no token; the "session" is a numeric `userID` returned by login.
- The old app polls every 10 s; community integrations poll every 30 s.

| Endpoint | Form fields | Result |
|---|---|---|
| `/api/Admin/Login` | `mail`, `userPwd` | `{"code": N}`; `code > 0` is the userID; `-2` account not found, `-4` bad password |
| `/api/CustomData/QueryUserDevice` | `userID` | JSON list, one entry per garden (per side for dual-side Farms) |
| `/api/Custom/UpdateDeviceConfig` | `userID`, `airGuid`, `chooseGarden`, `plantConfig` (JSON string) | `{"code": 1}` on success |
| `/api/Custom/AddUserDevice` | `userID`, `airGuid`, `deviceID` (raw code) | `{code, msg, sugName}`; `>0` ok, `-1` offline, `-2` invalid number, `-3` already bound |
| `/api/Custom/DeleteUserDevice` | | |
| `/api/Custom/QueryDeviceOnline` | `userID` or `airGuid` | online state |
| `/api/Custom/InitDeviceConfig` | `airGuid`, `plantConfig`, `isSync`, `chooseGarden` | |
| `/api/CustomData/QueryDeviceStatus` | `userID`, `airGuid` | |
| `/api/CustomData/BountyWifiLastVersion` | `deviceType`, `Version`, `airGuid` | `{versionName, versionCode, fw_url, pkgSize, deviceTypeValue, bwVersion}` (metadata only) |
| `/api/Admin/GetVerification`, `Register`, `ChangePwd`, `RetrievePwd`, `GetServerDomain` | account management | |

Old state fields (`PlantConfig`): `airGuid` (the MAC), `chooseGarden` (0 left, 1 right), `plantedName` (base64), `plantedDay`, `lightTemp`, `lightStat` (0 means on), `lightCycle`, `lightDimming`, `pumpStat` (0 means on), `pumpCycle`, `pumpLevel` (low-water flag), `pumpHydro`, `pumpDrain`, `pumpDrainState`, `nutriCycle`, `nutriRemindDay`, `nutriStatus`, `clock`, `hwVersion`, `swVersion`, `bwVersion`, `deviceIP`, `vacationMode`, `sunRise`, `sunSet`, `sunFunSwitch`, `audioAlarmCycle`, `audioAlarmStat`, `msgType`.

Control uses partial JSON, for example the light toggle sends `{"lightTemp": <int>}`; light dimming sends `{"lightDimming": N}`; farm lift sends `{"upCtl", "downCtl", "chooseGarden"}`; pump drain sends `{"pumpDrain", "pumpDrainState", "chooseGarden"}`. Push `msgType` values: 0 status, 1 bound or low water, 2 unbound or low nutrient, 3 online, 4 offline, 5 tips.

Mapping to the new API: field names differ (`lightCycle` to `light.cycle`, `pumpCycle` to `pump.cycle`) and the cycle encodings differ (hex to decimal).

---

## BLE grow light protocol

Included for completeness. It applies to the Stem, Tabletop and Trio grow lights, **not** to Wi-Fi gardens. **[APP]**

| Item | Value |
|---|---|
| GATT service | `0xAE3A` (advertised service `0xAF30`) |
| Write characteristic | `0xAE3B` |
| Notify characteristic | `0xAE3C` |
| Inner frame | `C5 | len (u16 LE) | cmd | hdrChk | payload | pChk`, where `hdrChk = (C5 + lenLo + lenHi + cmd) & 0xFF` and `pChk = sum(payload) & 0xFF` (not negated) |
| Outer frame | `5A | len | isEncrypt | body` from app to device; `A5` back |
| Encryption | AES-128-CBC with PKCS5 padding; key is the ASCII text `GrowLightBluetoo` (a fixed key shared by all devices), IV `12 34 56 78 9A BC DE F0` repeated twice |
| Chunking | 20-byte chunks with 20 ms gaps |

Commands: 1 VERSION, 2 TYPE, 3 UPLOAD_INFO, 4 GET_INFO, 5 CONTROL, 6 GET_MAC, 7 UPDATE, 8 UPDATE_INFO, 9 OTA_HEAD, 10 OTA_DATA, 11 OTA_END, 12 OTA_SUCCESS.

The status payload carries: planted type, RTC seconds since midnight (3 bytes LE), light-on and sun-function flags, light on/off times, days planted (u16 LE), dimming, sunrise, sunset, season mode and permanent dimming.

An existing Home Assistant integration for the Stem grow light already uses this protocol.

---

## Hardware

- The garden electronics are built by **Xiamen Intretech**, which is also the publisher named in the old app's package (`com.intretech.bounty`). The new app is `com.aerogarden.app`.
- Wi-Fi gardens use one of two module families, according to the old app's provisioning code and public FCC filings:
  - **Marvell 88MC200** (Cortex-M3) with an **88W8801** 2.4 GHz Wi-Fi chip, on a module marked "SM008A". Seen in the Harvest Elite (FCC ID 2AJNO1006).
  - **MediaTek MT7682** (Cortex-M4 Wi-Fi SoC), in later revisions (FCC filings `2AJNO1006MTK`, `2AJNO1009MTK`, `2AJNO-MT7682`). **[INF][FW]**
- Which chip a given Bounty Elite has depends on its build date and revision; the FCC ID on its label or the on-screen firmware version (`KFW-*` = MediaTek MT7682) identifies it.
- Only 2.4 GHz Wi-Fi is supported.
- **Two-processor architecture (verified on `KFW-V0.47 / SW-V1.02`):** On MediaTek Bounty Elite units, the MT7682 Wi-Fi SoC (`KFW`) runs FreeRTOS + lwIP + mbedTLS + librws and communicates over UART1 (`0xC5`-framed binary packets) with the separate main controller MCU (`SW`) and display/UI assets (`TU`). The BLE grow-light firmware (`AeroGarden_HW-V9.0_SW-V0.02.bin`) in the old Android app covers Bluetooth-only lights. **[FW]**

---

## Resolved & open questions

### Resolved by live capture & firmware analysis (2026-12-06)

- **Garden-to-cloud protocol:** `&*#S#*&{...}&*#E#*&` JSON over `TLSv1.2` (`AES128-SHA`) RFC 6455 WebSocket (`x-ais-aerogarden:1`, `Sec-WebSocket-Protocol: chat`), commands `0–7`, live `plantStatus` and partial `plantConfig`.
- **Certificate validation & rollback:** Firmware validates the server certificate chain against the RAM-cached `GetCA` certificate (`KFW` header + `intretech_crc32`, optional DNS hostname steering via `websocketHost`/`websocketPort`). Nothing is written to flash; removing DNS + power-cycling restores stock trust.
- **LAN port `8080` on Bounty Elite:** `farmSocketServerEntry` parses only `0x3d` (Farm trellis lift) and auto-stops on timeout/close, exposing no local API on Bounty units.
- **Units & schedules in link B:** `lightDimming` is `0..100`; `sunRise` and `sunSet` are minutes (paired requirement + toggle-trigger `sunFunSwitch`); `pumpRemind4Hour`, `nutriStatus: 2`, and coupled `audioAlarm*` behavior verified in firmware and on hardware.

### Still open

1. Body/behavior of `PUT v1/devices/{id}/environment` in the phone cloud REST API.
2. Live `SW-V1.02` / `TU-V0.01` MCU binary internals (no `fw_url` is served by `command: 6`).
3. Live confirmation on older Marvell (`mfw` / `MFW-*`), Farm 12/24 dual-zone (`chooseGarden: 1` & `pumpDrain`), and Harvest models.
4. Cloud-side Firestore document schema details and `app1`/`app3` legacy endpoint retention.
