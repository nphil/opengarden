"""Base entity and platform registration helper for OpenGarden devices."""

from __future__ import annotations

from collections.abc import Callable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, SIGNAL_DEVICE_NEW, SIGNAL_DEVICE_UPDATE
from .hub import OpenGardenDevice, OpenGardenHub


class OpenGardenEntity(Entity):
    """Shared base entity subscribed to local push updates for one garden."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, hub: OpenGardenHub, mac: str, key: str) -> None:
        self.hub = hub
        self.mac = mac
        self._attr_unique_id = f"{mac}_{key}"

    @property
    def device(self) -> OpenGardenDevice:
        return self.hub.devices[self.mac]

    @property
    def available(self) -> bool:
        # Connected but no plantStatus yet (the first ~5 s after HA starts or the
        # garden reboots): report unavailable, never made-up "low water" defaults.
        dev = self.hub.devices.get(self.mac)
        return bool(dev and dev.connected and dev.state)

    @property
    def device_info(self) -> DeviceInfo:
        dev = self.hub.devices.get(self.mac)
        state = dev.state if dev else {}
        sw_ver = str(state.get("swVersion") or "")
        hw_ver = str(state.get("hwVersion") or "")
        model = "Bounty Elite" if sw_ver.startswith("KFW") else "Wi-Fi Garden"
        return DeviceInfo(
            identifiers={(DOMAIN, self.mac)},
            connections={(CONNECTION_NETWORK_MAC, self.mac)},
            manufacturer="AeroGarden",
            name="AeroGarden",
            model=model,
            sw_version=sw_ver or None,
            hw_version=hw_ver or None,
        )

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass,
                f"{SIGNAL_DEVICE_UPDATE}_{self.mac}",
                self._handle_update,
            )
        )

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()


def register_platform_devices(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
    factory: Callable[[OpenGardenHub, str], list[Entity]],
) -> None:
    """Register entities for existing and future connected gardens."""
    hub: OpenGardenHub = entry.runtime_data
    added: set[str] = set()

    @callback
    def _add_for_mac(mac: str) -> None:
        if mac in added:
            return
        added.add(mac)
        async_add_entities(factory(hub, mac))

    for mac in list(hub.devices):
        _add_for_mac(mac)

    entry.async_on_unload(
        async_dispatcher_connect(hass, SIGNAL_DEVICE_NEW, _add_for_mac)
    )
