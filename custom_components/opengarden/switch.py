"""Switch platform for OpenGarden."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenHub


@dataclass(frozen=True)
class _SwitchSpec:
    key: str
    name: str
    icon: str
    state_field: str
    category: EntityCategory | None = None


_SWITCHES: tuple[_SwitchSpec, ...] = (
    _SwitchSpec(
        "sunrise_sunset",
        "Sunrise & Sunset",
        "mdi:weather-sunset-up",
        "sunFunStatus",
        EntityCategory.CONFIG,
    ),
    _SwitchSpec(
        "vacation_mode",
        "Vacation Mode",
        "mdi:palm-tree",
        "vacationMode",
        EntityCategory.CONFIG,
    ),
    _SwitchSpec(
        "audio_alerts",
        "Audio Alerts",
        "mdi:volume-high",
        "audioAlarmStat",
        EntityCategory.CONFIG,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden switch entities."""
    def _factory(hub: OpenGardenHub, mac: str) -> list[OpenGardenEntity]:
        entities: list[OpenGardenEntity] = [OpenGardenPumpTestSwitch(hub, mac)]
        entities.extend(OpenGardenBoolSwitch(hub, mac, spec) for spec in _SWITCHES)
        return entities

    register_platform_devices(hass, entry, async_add_entities, _factory)


class OpenGardenPumpTestSwitch(OpenGardenEntity, SwitchEntity):
    """Switch to run or stop the pump test cycle."""

    _attr_name = "Pump Test"
    _attr_icon = "mdi:water-pump"

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "pump_test")

    @property
    def is_on(self) -> bool:
        return int(self.device.state.get("pumpStat") or 0) == 1

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.hub.async_send_control(self.mac, {"pumpTest": 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        pump_cycle = str(self.device.state.get("pumpCycle") or "00050019")
        await self.hub.async_send_control(self.mac, {"pumpCycle": pump_cycle})


class OpenGardenBoolSwitch(OpenGardenEntity, SwitchEntity):
    """Generic 0/1 plantConfig toggle switch."""

    def __init__(self, hub: OpenGardenHub, mac: str, spec: _SwitchSpec) -> None:
        super().__init__(hub, mac, spec.key)
        self._spec = spec
        self._attr_name = spec.name
        self._attr_icon = spec.icon
        self._attr_entity_category = spec.category

    @property
    def is_on(self) -> bool:
        return int(self.device.state.get(self._spec.state_field) or 0) == 1

    async def _set_value(self, val: int) -> None:
        state = self.device.state
        if self._spec.key == "sunrise_sunset":
            raw_sr = state.get("sunRise")
            raw_ss = state.get("sunSet")
            payload: dict[str, Any] = {
                "sunFunSwitch": val,
                "sunRise": int(raw_sr) if raw_sr is not None else 30,
                "sunSet": int(raw_ss) if raw_ss is not None else 30,
            }
        elif self._spec.key == "audio_alerts":
            raw_set = state.get("audioAlarmCycleSet")
            payload = {
                "audioAlarmStat": val,
                "audioAlarmCycleSet": int(raw_set) if raw_set is not None else 0,
                "audioAlarmCycle": str(state.get("audioAlarmCycle") or "08001400"),
            }
        else:
            payload = {self._spec.state_field: val}
        await self.hub.async_send_control(self.mac, payload)

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._set_value(1)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._set_value(0)
