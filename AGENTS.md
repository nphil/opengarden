# OpenGarden: map for contributors and coding agents

Local control of AeroGarden Wi-Fi gardens from Home Assistant, with no cloud. The garden is
tricked by one local DNS record (`app5.aerogarden.com` -> Home Assistant) into fetching our CA
over HTTP and opening its TLS WebSocket to the integration instead of the vendor.

## Layout

| Path | What it is |
|---|---|
| `custom_components/opengarden/hub.py` | The whole server: CA endpoints, TLS WebSocket sessions, device state, control frames, automatic clock sync |
| `custom_components/opengarden/const.py` | Constants and the hex encoders/decoders (`lightCycle`, `pumpCycle`, `clock`) |
| `custom_components/opengarden/entity.py` | Base entity (availability, device info) and per-garden entity registration |
| `custom_components/opengarden/{light,switch,number,time,select,button,sensor,binary_sensor}.py` | One file per entity platform; each maps `plantStatus` fields to state and writes `plantConfig` keys |
| `custom_components/opengarden/www/opengarden-card.js` | The dashboard card (single file, no build step) |
| `bridge/` | Optional standalone copy of the server for captures and split-port setups |
| `docs/architecture.md` | How it works now: endpoints, entities, availability, clock sync, card, known limits |
| `docs/protocol.md` | Wire protocol and firmware findings (field meanings, quirks) |
| `docs/research.md` | Background and prior work |
| `tests/` | Hub unit tests |
| `local-config/` | Git-ignored: certificates, logs, firmware dumps. Never commit |

## Run the checks

```bash
cd /data/home/opengarden
PYTHONPATH=. /data/home/.cache/kibble-venv-ha/bin/python -m unittest discover -s tests
node --check custom_components/opengarden/www/opengarden-card.js
```

Any Python environment with `homeassistant` installed works; the tests need no garden and no
running Home Assistant.

## Release and install

1. Bump `version` in `custom_components/opengarden/manifest.json` (the card's browser cache key),
   `CARD_VERSION` at the top of `www/opengarden-card.js`, and the version shown in `README.md`.
2. Commit, push to `main`, and publish a GitHub release tagged `vX.Y.Z` on `nphil/opengarden`.
3. In Home Assistant: Settings > Marketplace > OpenGarden > update.
4. Card-only changes are live after a browser refresh. **Python changes need a Home Assistant
   restart.**

## Rules

- Entities other than **Connected** must be unavailable until the first `plantStatus` of a
  session; never derive a state from an empty `dev.state`.
- All writes go through `OpenGardenHub.async_send_control()` (partial `plantConfig`). Respect
  the firmware quirks in `docs/protocol.md`: `sunFunSwitch: 1` is a toggle, `sunRise` and
  `sunSet` must be sent together, the three audio-alert keys must be sent together.
- Clock handling has one path, `async_sync_clock()`. Do not add automations or helper entities
  for it.
- The card must work with entities missing or unavailable and from 320 px wide; it confirms an
  action only after Home Assistant accepted the call.
- A behaviour change is finished only when `docs/architecture.md` (and `docs/protocol.md` for
  wire findings) say so in the same commit.
