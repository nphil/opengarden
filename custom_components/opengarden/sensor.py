"""Sensor platform for OpenGarden."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import decode_clock, decode_light_cycle, decode_pump_cycle
from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenDevice, OpenGardenHub


def _water_level(dev: OpenGardenDevice) -> str | None:
    if not dev.state:
        return None
    level = int(dev.state.get("pumpLevel") or 0)
    alarm = int(dev.state.get("pumpAlarmFlag") or 0)
    return "ok" if level >= 1 and alarm == 0 else "low"


def _light_schedule(dev: OpenGardenDevice) -> str | None:
    parsed = decode_light_cycle(dev.state.get("lightCycle"))
    if parsed is None:
        return None
    (on_h, on_m), (off_h, off_m) = parsed
    return f"{on_h:02d}:{on_m:02d} – {off_h:02d}:{off_m:02d}"


def _pump_schedule(dev: OpenGardenDevice) -> str | None:
    parsed = decode_pump_cycle(dev.state.get("pumpCycle"))
    if parsed is None:
        return None
    on_min, off_min = parsed
    return f"{on_min} min on / {off_min} min off"


@dataclass(frozen=True)
class _SensorSpec:
    key: str
    name: str
    icon: str
    value_fn: Callable[[OpenGardenDevice], Any]
    device_class: SensorDeviceClass | None = None
    state_class: SensorStateClass | None = None
    unit: str | None = None
    options: list[str] | None = None
    category: EntityCategory | None = None
    enabled_default: bool = True


_SENSORS: tuple[_SensorSpec, ...] = (
    _SensorSpec(
        "water_level",
        "Water Level",
        "mdi:water-percent",
        _water_level,
        device_class=SensorDeviceClass.ENUM,
        options=["low", "ok"],
    ),
    _SensorSpec(
        "plant_food_reminder",
        "Plant Food Reminder",
        "mdi:flask-outline",
        lambda d: d.state.get("nutriRemindDay"),
        state_class=SensorStateClass.MEASUREMENT,
        unit=UnitOfTime.DAYS,
    ),
    _SensorSpec(
        "light_schedule",
        "Light Schedule",
        "mdi:calendar-clock",
        _light_schedule,
    ),
    _SensorSpec(
        "pump_schedule",
        "Pump Schedule",
        "mdi:pump",
        _pump_schedule,
    ),
    _SensorSpec(
        "garden_clock",
        "Garden Clock",
        "mdi:clock-outline",
        lambda d: decode_clock(d.state.get("clock")),
    ),
    _SensorSpec(
        "firmware",
        "Firmware",
        "mdi:chip",
        lambda d: d.state.get("swVersion"),
        category=EntityCategory.DIAGNOSTIC,
        enabled_default=False,
    ),
    _SensorSpec(
        "ip_address",
        "IP Address",
        "mdi:ip-network-outline",
        lambda d: d.device_ip or None,
        category=EntityCategory.DIAGNOSTIC,
        enabled_default=False,
    ),
    _SensorSpec(
        "wifi_ssid",
        "Wi-Fi SSID",
        "mdi:wifi",
        lambda d: d.state.get("bwConnectedSsid"),
        category=EntityCategory.DIAGNOSTIC,
        enabled_default=False,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden sensor entities."""
    register_platform_devices(
        hass,
        entry,
        async_add_entities,
        lambda hub, mac: [OpenGardenSensor(hub, mac, spec) for spec in _SENSORS],
    )


class OpenGardenSensor(OpenGardenEntity, SensorEntity):
    """Sensor exposing AeroGarden status and schedule values."""

    def __init__(self, hub: OpenGardenHub, mac: str, spec: _SensorSpec) -> None:
        super().__init__(hub, mac, spec.key)
        self._spec = spec
        self._attr_name = spec.name
        self._attr_icon = spec.icon
        self._attr_device_class = spec.device_class
        self._attr_state_class = spec.state_class
        self._attr_native_unit_of_measurement = spec.unit
        self._attr_options = spec.options
        self._attr_entity_category = spec.category
        self._attr_entity_registry_enabled_default = spec.enabled_default

    @property
    def native_value(self) -> Any:
        return self._spec.value_fn(self.device)
