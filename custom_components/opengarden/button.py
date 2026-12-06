"""Button platform for OpenGarden."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import encode_clock
from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenHub


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden button entities."""
    register_platform_devices(
        hass,
        entry,
        async_add_entities,
        lambda hub, mac: [
            OpenGardenResetPlantFoodButton(hub, mac),
            OpenGardenSnoozeLowWaterButton(hub, mac),
            OpenGardenSyncClockButton(hub, mac),
        ],
    )


class OpenGardenResetPlantFoodButton(OpenGardenEntity, ButtonEntity):
    """Button to reset the nutrient reminder countdown."""

    _attr_name = "Reset Plant Food"
    _attr_icon = "mdi:flask-plus-outline"

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "reset_plant_food")

    async def async_press(self) -> None:
        cycle = int(self.device.state.get("nutriCycle") or 14)
        await self.hub.async_send_control(
            self.mac,
            {
                "nutriRemindDay": cycle,
                "nutriStatus": 2,
            },
        )


class OpenGardenSnoozeLowWaterButton(OpenGardenEntity, ButtonEntity):
    """Button to snooze the low-water alert for 4 hours."""

    _attr_name = "Snooze Low Water"
    _attr_icon = "mdi:alarm-snooze"

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "snooze_low_water")

    async def async_press(self) -> None:
        await self.hub.async_send_control(self.mac, {"pumpRemind4Hour": 1})


class OpenGardenSyncClockButton(OpenGardenEntity, ButtonEntity):
    """Button to sync the garden's RTC clock to Home Assistant's local time."""

    _attr_name = "Sync Clock"
    _attr_icon = "mdi:clock-check-outline"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "sync_clock")

    async def async_press(self) -> None:
        now = dt_util.now()
        await self.hub.async_send_control(
            self.mac, {"clock": encode_clock(now.hour, now.minute, now.second)}
        )
