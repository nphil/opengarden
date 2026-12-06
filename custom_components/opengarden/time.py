"""Time platform for OpenGarden light and audio alert schedules."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import time as dt_time
from typing import Any

from homeassistant.components.time import TimeEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import decode_light_cycle, encode_light_cycle
from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenHub


@dataclass(frozen=True)
class _TimeSpec:
    key: str
    name: str
    icon: str
    state_field: str
    default_hex: str
    is_start: bool
    extra_flag: str | None = None


_TIMES: tuple[_TimeSpec, ...] = (
    _TimeSpec("light_on_time", "Light On Time", "mdi:lightbulb-on-outline", "lightCycle", "0300121e", True),
    _TimeSpec("light_off_time", "Light Off Time", "mdi:lightbulb-off-outline", "lightCycle", "0300121e", False),
    _TimeSpec("audio_alerts_start", "Audio Alerts Start", "mdi:bell-ring-outline", "audioAlarmCycle", "08001400", True, "audioAlarmCycleSet"),
    _TimeSpec("audio_alerts_end", "Audio Alerts End", "mdi:bell-off-outline", "audioAlarmCycle", "08001400", False, "audioAlarmCycleSet"),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden time entities."""
    register_platform_devices(
        hass,
        entry,
        async_add_entities,
        lambda hub, mac: [OpenGardenScheduleTime(hub, mac, spec) for spec in _TIMES],
    )


class OpenGardenScheduleTime(OpenGardenEntity, TimeEntity):
    """Half-schedule HH:MM time stored in an 8-char hex cycle field."""

    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, hub: OpenGardenHub, mac: str, spec: _TimeSpec) -> None:
        super().__init__(hub, mac, spec.key)
        self._spec = spec
        self._attr_name = spec.name
        self._attr_icon = spec.icon

    @property
    def native_value(self) -> dt_time | None:
        parsed = decode_light_cycle(self.device.state.get(self._spec.state_field))
        if parsed is None:
            return None
        hh, mm = parsed[0] if self._spec.is_start else parsed[1]
        return dt_time(hour=hh, minute=mm)

    async def async_set_value(self, value: dt_time) -> None:
        cur = decode_light_cycle(
            self.device.state.get(self._spec.state_field) or self._spec.default_hex
        ) or ((8, 0), (20, 0))
        if self._spec.is_start:
            new_hex = encode_light_cycle(value.hour, value.minute, cur[1][0], cur[1][1])
        else:
            new_hex = encode_light_cycle(cur[0][0], cur[0][1], value.hour, value.minute)
        payload: dict[str, Any] = {self._spec.state_field: new_hex}
        if self._spec.extra_flag:
            payload[self._spec.extra_flag] = 1
            raw_stat = self.device.state.get("audioAlarmStat")
            payload["audioAlarmStat"] = int(raw_stat) if raw_stat is not None else 0
        await self.hub.async_send_control(self.mac, payload)
