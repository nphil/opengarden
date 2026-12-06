"""Select platform for OpenGarden."""

from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import PLANT_TYPES, PLANT_TYPE_BY_NAME
from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenHub


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden select entities."""
    register_platform_devices(
        hass, entry, async_add_entities, lambda hub, mac: [OpenGardenPlantTypeSelect(hub, mac)]
    )


class OpenGardenPlantTypeSelect(OpenGardenEntity, SelectEntity):
    """Select entity for the garden's planted crop profile."""

    _attr_name = "Plant Type"
    _attr_icon = "mdi:leaf"
    _attr_entity_category = EntityCategory.CONFIG
    _attr_options = list(PLANT_TYPES.values())

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "plant_type")

    @property
    def current_option(self) -> str | None:
        val = self.device.state.get("plantedType")
        if val is None:
            return None
        return PLANT_TYPES.get(int(val), "Custom")

    async def async_select_option(self, option: str) -> None:
        idx = PLANT_TYPE_BY_NAME.get(option)
        if idx is None:
            raise ValueError(f"Unknown plant type: {option}")
        await self.hub.async_send_control(self.mac, {"plantedType": idx})
