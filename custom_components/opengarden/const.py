"""Constants and wire-encoding helpers for OpenGarden."""

from __future__ import annotations

from datetime import datetime

DOMAIN = "opengarden"
HOSTNAME = "app5.aerogarden.com"

DEFAULT_TLS_PORT = 8443
DEFAULT_HTTP_PORT = 80
DEFAULT_VERSION_CODE = 300003
DEFAULT_VERSION_TAG = "2041"

CONF_TLS_PORT = "tls_port"
CONF_HTTP_MODE = "http_mode"
CONF_HTTP_PORT = "http_port"
CONF_VERSION_CODE = "version_code"
CONF_REVERT_STOCK_CA = "revert_stock_ca"

HTTP_MODE_AUTO = "auto"
HTTP_MODE_HA_HTTP = "ha_http"
HTTP_MODE_STANDALONE = "standalone"
HTTP_MODE_DISABLED = "disabled"

CARD_ASSET_BASE = "/opengarden"
CARD_FILENAME = "opengarden-card.js"
CARD_URL = f"{CARD_ASSET_BASE}/{CARD_FILENAME}"

SIGNAL_DEVICE_NEW = f"{DOMAIN}_device_new"
SIGNAL_DEVICE_UPDATE = f"{DOMAIN}_device_update"

PLANT_TYPES: dict[int, str] = {
    0: "Herbs",
    1: "Tomatoes",
    2: "Lettuce",
    3: "Peppers",
    4: "Flowers",
    5: "Seed Starter",
    6: "Grow Bowl",
    7: "Custom",
    8: "Microgreens",
}
PLANT_TYPE_BY_NAME: dict[str, int] = {name: idx for idx, name in PLANT_TYPES.items()}


def decode_light_cycle(hex_str: str | None) -> tuple[tuple[int, int], tuple[int, int]] | None:
    """Parse 8 hex chars (onHH onMM offHH offMM) into ((on_h, on_m), (off_h, off_m))."""
    if not hex_str or len(hex_str) != 8:
        return None
    try:
        on_h = int(hex_str[0:2], 16)
        on_m = int(hex_str[2:4], 16)
        off_h = int(hex_str[4:6], 16)
        off_m = int(hex_str[6:8], 16)
    except ValueError:
        return None
    if not (0 <= on_h <= 23 and 0 <= on_m <= 59 and 0 <= off_h <= 23 and 0 <= off_m <= 59):
        return None
    return (on_h, on_m), (off_h, off_m)


def encode_light_cycle(on_h: int, on_m: int, off_h: int, off_m: int) -> str:
    """Encode on/off hour+minute into 8-char hex lightCycle."""
    return f"{on_h:02x}{on_m:02x}{off_h:02x}{off_m:02x}"


def decode_pump_cycle(hex_str: str | None) -> tuple[int, int] | None:
    """Parse 8 hex chars ({on:04x}{off:04x}) into (on_minutes, off_minutes)."""
    if not hex_str or len(hex_str) != 8:
        return None
    try:
        on_min = int(hex_str[0:4], 16)
        off_min = int(hex_str[4:8], 16)
    except ValueError:
        return None
    return on_min, off_min


def encode_pump_cycle(on_min: int, off_min: int) -> str:
    """Encode pump on/off minutes into 8-char hex pumpCycle."""
    return f"{max(0, on_min):04x}{max(0, off_min):04x}"


def decode_clock(hex_str: str | None) -> str | None:
    """Parse 6 hex chars (HHMMSS) into 'HH:MM:SS'."""
    if not hex_str or len(hex_str) != 6:
        return None
    try:
        hh = int(hex_str[0:2], 16)
        mm = int(hex_str[2:4], 16)
        ss = int(hex_str[4:6], 16)
    except ValueError:
        return None
    if not (0 <= hh <= 23 and 0 <= mm <= 59 and 0 <= ss <= 59):
        return None
    return f"{hh:02d}:{mm:02d}:{ss:02d}"


def encode_clock(hour: int, minute: int, second: int) -> str:
    """Encode hour, minute, second into 6-char hex clock."""
    return f"{hour:02x}{minute:02x}{second:02x}"


def clock_drift_seconds(hex_str: str | None, now: datetime) -> int | None:
    """Return shortest circular distance in seconds between garden clock and local time."""
    parsed = decode_clock(hex_str)
    if parsed is None:
        return None
    hh, mm, ss = (int(part) for part in parsed.split(":"))
    garden_sec = hh * 3600 + mm * 60 + ss
    local_sec = now.hour * 3600 + now.minute * 60 + now.second
    diff = abs(garden_sec - local_sec)
    return min(diff, 86400 - diff)


def decode_audio_cycle(hex_str: str | None) -> tuple[tuple[int, int], tuple[int, int]] | None:
    """Parse 8 hex chars (startHH startMM endHH endMM) into ((sh, sm), (eh, em))."""
    return decode_light_cycle(hex_str)
