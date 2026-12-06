"""Binary sensor platform for OpenGarden."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenDevice, OpenGardenHub


@dataclass(frozen=True)
class _BinarySpec:
    key: str
    name: str
    icon: str
    device_class: BinarySensorDeviceClass | None
    is_on_fn: Callable[[OpenGardenDevice], bool]
    category: EntityCategory | None = None


_BINARY_SENSORS: tuple[_BinarySpec, ...] = (
    _BinarySpec(
        "low_water",
        "Low Water",
        "mdi:water-alert-outline",
        BinarySensorDeviceClass.PROBLEM,
        lambda d: int(d.state.get("pumpLevel") or 0) == 0
        or int(d.state.get("pumpAlarmFlag") or 0) == 1,
    ),
    _BinarySpec(
        "add_plant_food",
        "Add Plant Food",
        "mdi:flask-empty-outline",
        BinarySensorDeviceClass.PROBLEM,
        lambda d: int(d.state.get("nutriRemindDay") or 0) == 0
        or int(d.state.get("nutriAlarmFlag") or 0) == 1
        or int(d.state.get("nutriStatusFlag") or 0) == 1,
    ),
    _BinarySpec(
        "pump_running",
        "Pump Running",
        "mdi:water-pump",
        BinarySensorDeviceClass.RUNNING,
        lambda d: int(d.state.get("pumpStat") or 0) == 1,
    ),
    _BinarySpec(
        "pump_safety_mode",
        "Pump Safety Mode",
        "mdi:shield-check-outline",
        None,
        lambda d: int(d.state.get("pumpSafetyMode") or 0) == 1,
        EntityCategory.DIAGNOSTIC,
    ),
    _BinarySpec(
        "hydro_mode",
        "Hydro Mode",
        "mdi:waves",
        None,
        lambda d: int(d.state.get("pumpHydro") or 0) == 1,
        EntityCategory.DIAGNOSTIC,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden binary sensor entities."""
    def _factory(hub: OpenGardenHub, mac: str) -> list[OpenGardenEntity]:
        entities: list[OpenGardenEntity] = [OpenGardenConnectedSensor(hub, mac)]
        entities.extend(
            OpenGardenStateBinarySensor(hub, mac, spec) for spec in _BINARY_SENSORS
        )
        return entities

    register_platform_devices(hass, entry, async_add_entities, _factory)


class OpenGardenConnectedSensor(OpenGardenEntity, BinarySensorEntity):
    """Connectivity binary sensor that stays available while offline."""

    _attr_name = "Connected"
    _attr_icon = "mdi:lan-connect"
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY

    def __init__(self, hub: OpenGardenHub, mac: str) -> None:
        super().__init__(hub, mac, "connected")

    @property
    def available(self) -> bool:
        return True

    @property
    def is_on(self) -> bool:
        dev = self.hub.devices.get(self.mac)
        return bool(dev and dev.connected)


class OpenGardenStateBinarySensor(OpenGardenEntity, BinarySensorEntity):
    """Binary sensor derived from live plantStatus fields."""

    def __init__(self, hub: OpenGardenHub, mac: str, spec: _BinarySpec) -> None:
        super().__init__(hub, mac, spec.key)
        self._spec = spec
        self._attr_name = spec.name
        self._attr_icon = spec.icon
        if spec.device_class is not None:
            self._attr_device_class = spec.device_class
        self._attr_entity_category = spec.category

    @property
    def is_on(self) -> bool:
        return self._spec.is_on_fn(self.device)
