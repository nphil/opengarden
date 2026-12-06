"""The OpenGarden local AeroGarden integration."""

from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import (
    EVENT_HOMEASSISTANT_STARTED,
    EVENT_HOMEASSISTANT_STOP,
    Platform,
)
from homeassistant.core import CoreState, Event, HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.event import async_call_later
from homeassistant.loader import async_get_integration

from .const import (
    CARD_ASSET_BASE,
    CARD_URL,
    CONF_HTTP_MODE,
    CONF_HTTP_PORT,
    CONF_REVERT_STOCK_CA,
    CONF_TLS_PORT,
    CONF_VERSION_CODE,
    DEFAULT_HTTP_PORT,
    DEFAULT_TLS_PORT,
    DEFAULT_VERSION_CODE,
    DOMAIN,
    HTTP_MODE_AUTO,
)
from .hub import OpenGardenHub

_LOGGER = logging.getLogger(__name__)
_STATIC_PATH_KEY = f"{DOMAIN}_static_path_registered"

PLATFORMS: list[Platform] = [
    Platform.LIGHT,
    Platform.SWITCH,
    Platform.NUMBER,
    Platform.TIME,
    Platform.SELECT,
    Platform.BUTTON,
    Platform.SENSOR,
    Platform.BINARY_SENSOR,
]


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up OpenGarden from a config entry."""
    cfg = {**entry.data, **entry.options}
    hub = OpenGardenHub(
        hass,
        tls_port=int(cfg.get(CONF_TLS_PORT, DEFAULT_TLS_PORT)),
        http_mode=str(cfg.get(CONF_HTTP_MODE, HTTP_MODE_AUTO)),
        http_port=int(cfg.get(CONF_HTTP_PORT, DEFAULT_HTTP_PORT)),
        version_code=int(cfg.get(CONF_VERSION_CODE, DEFAULT_VERSION_CODE)),
        revert_stock_ca=bool(cfg.get(CONF_REVERT_STOCK_CA, False)),
    )
    await hub.async_start()
    try:
        entry.runtime_data = hub

        dev_reg = dr.async_get(hass)
        for dev_entry in dr.async_entries_for_config_entry(dev_reg, entry.entry_id):
            for domain, ident in dev_entry.identifiers:
                if domain == DOMAIN:
                    hub.seed_device(ident)

        async def _on_stop(_event: Event) -> None:
            await hub.async_stop()

        entry.async_on_unload(
            hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, _on_stop)
        )
        entry.async_on_unload(entry.add_update_listener(_async_reload_entry))

        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
        await _async_register_card(hass)
    except Exception:
        await hub.async_stop()
        raise
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload an OpenGarden config entry."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    hub: OpenGardenHub | None = getattr(entry, "runtime_data", None)
    if hub is not None:
        await hub.async_stop()
    return unload_ok


async def _async_reload_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def _async_register_card(hass: HomeAssistant) -> None:
    """Serve the bundled Lovelace card and register it as a storage resource."""
    if not hass.data.get(_STATIC_PATH_KEY):
        hass.data[_STATIC_PATH_KEY] = True
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    CARD_ASSET_BASE,
                    str(Path(__file__).parent / "www"),
                    cache_headers=False,
                )
            ]
        )

    if hass.state is CoreState.running:
        await _async_add_resource(hass)
    else:

        async def _on_started(_event: Event) -> None:
            await _async_add_resource(hass)

        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _on_started)


async def _async_add_resource(hass: HomeAssistant, retries: int = 12) -> None:
    """Create or update the Lovelace resource entry for opengarden-card."""
    lovelace = hass.data.get("lovelace")
    resources = getattr(lovelace, "resources", None)
    mode = getattr(lovelace, "resource_mode", None) or getattr(lovelace, "mode", None)
    if resources is None or mode != "storage":
        _LOGGER.info(
            "Lovelace not in storage mode (mode=%s); add %s manually",
            mode,
            CARD_URL,
        )
        return

    if not resources.loaded:
        if retries <= 0:
            _LOGGER.warning(
                "Lovelace resources never loaded; add %s manually", CARD_URL
            )
            return

        async def _retry(_now) -> None:
            await _async_add_resource(hass, retries - 1)

        async_call_later(hass, 5, _retry)
        return

    try:
        integration = await async_get_integration(hass, DOMAIN)
        url = f"{CARD_URL}?v={integration.version}"
        existing = next(
            (
                item
                for item in resources.async_items()
                if item.get("url", "").split("?")[0] == CARD_URL
            ),
            None,
        )
        if existing is None:
            await resources.async_create_item({"res_type": "module", "url": url})
            _LOGGER.info("Registered OpenGarden card resource %s", url)
        elif existing["url"] != url:
            await resources.async_update_item(existing["id"], {"url": url})
            _LOGGER.info("Updated OpenGarden card resource to %s", url)
    except Exception:  # noqa: BLE001 - optional UI resource must never break hub setup
        _LOGGER.exception("Could not register OpenGarden card resource")
