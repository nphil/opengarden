"""Light platform for OpenGarden."""

from __future__ import annotations

from typing import Any

from homeassistant.components.light import ATTR_BRIGHTNESS, ColorMode, LightEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenHub


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden light entities."""
    register_platform_devices(
        hass, entry, async_add_entities, lambda hub, mac: [OpenGardenGrowLight(hub, mac)]
    )


class OpenGardenGrowLight(OpenGardenEntity, LightEntity):
    """Dimmable grow light on an AeroGarden."""

    _attr_name = "Grow Light"
    _attr_icon = "mdi:ceiling-light-outline"
    _attr_supported_color_modes = {ColorMode.BRIGHTNESS}
    _attr_color_mode = ColorMode.BRIGHTNESS

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "grow_light")

    @property
    def is_on(self) -> bool:
        return int(self.device.state.get("lightDimming") or 0) > 0

    @property
    def brightness(self) -> int:
        dim = int(self.device.state.get("lightDimming") or 0)
        return max(0, min(255, round(dim * 255 / 100)))

    async def async_turn_on(self, **kwargs: Any) -> None:
        if ATTR_BRIGHTNESS in kwargs:
            pct = max(1, min(100, round(kwargs[ATTR_BRIGHTNESS] * 100 / 255)))
        else:
            pct = self.device.last_nonzero_dimming or 100
        light_cycle = str(self.device.state.get("lightCycle") or "0300121e")
        await self.hub.async_send_control(
            self.mac,
            {"lightCycle": light_cycle, "lightTemp": 1, "lightDimming": pct},
        )

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.hub.async_send_control(self.mac, {"lightDimming": 0})
