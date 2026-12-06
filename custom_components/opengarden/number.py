"""Number platform for OpenGarden."""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import decode_pump_cycle, encode_pump_cycle
from .entity import OpenGardenEntity, register_platform_devices
from .hub import OpenGardenHub


@dataclass(frozen=True)
class _IntNumberSpec:
    key: str
    name: str
    icon: str
    field: str
    min_value: float
    max_value: float
    step: float
    unit: str
    mode: NumberMode


_INT_NUMBERS: tuple[_IntNumberSpec, ...] = (
    _IntNumberSpec(
        "sunrise_duration",
        "Sunrise Duration",
        "mdi:weather-sunset-up",
        "sunRise",
        0,
        60,
        5,
        UnitOfTime.MINUTES,
        NumberMode.SLIDER,
    ),
    _IntNumberSpec(
        "sunset_duration",
        "Sunset Duration",
        "mdi:weather-sunset-down",
        "sunSet",
        0,
        60,
        5,
        UnitOfTime.MINUTES,
        NumberMode.SLIDER,
    ),
    _IntNumberSpec(
        "nutrient_cycle",
        "Nutrient Cycle",
        "mdi:flask-outline",
        "nutriCycle",
        1,
        30,
        1,
        UnitOfTime.DAYS,
        NumberMode.BOX,
    ),
    _IntNumberSpec(
        "days_planted",
        "Days Planted",
        "mdi:sprout",
        "plantedDay",
        0,
        999,
        1,
        UnitOfTime.DAYS,
        NumberMode.BOX,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up OpenGarden number entities."""
    def _factory(hub: OpenGardenHub, mac: str) -> list[OpenGardenEntity]:
        entities: list[OpenGardenEntity] = [
            OpenGardenIntNumber(hub, mac, spec) for spec in _INT_NUMBERS
        ]
        entities.extend([
            OpenGardenPumpDurationNumber(hub, mac, is_on_part=True),
            OpenGardenPumpDurationNumber(hub, mac, is_on_part=False),
        ])
        return entities

    register_platform_devices(hass, entry, async_add_entities, _factory)


class OpenGardenIntNumber(OpenGardenEntity, NumberEntity):
    """Integer configuration number mapped directly to a plantConfig key."""

    _attr_entity_category = EntityCategory.CONFIG

    def __init__(
        self, hub: OpenGardenHub, mac: str, spec: _IntNumberSpec
    ) -> None:
        super().__init__(hub, mac, spec.key)
        self._spec = spec
        self._attr_name = spec.name
        self._attr_icon = spec.icon
        self._attr_native_min_value = spec.min_value
        self._attr_native_max_value = spec.max_value
        self._attr_native_step = spec.step
        self._attr_native_unit_of_measurement = spec.unit
        self._attr_mode = spec.mode

    @property
    def native_value(self) -> float | None:
        val = self.device.state.get(self._spec.field)
        return float(val) if val is not None else None

    async def async_set_native_value(self, value: float) -> None:
        val = int(round(value))
        if self._spec.field in ("sunRise", "sunSet"):
            state = self.device.state
            raw_sun = state.get("sunFunStatus")
            raw_sr = state.get("sunRise")
            raw_ss = state.get("sunSet")
            sunrise = val if self._spec.field == "sunRise" else (int(raw_sr) if raw_sr is not None else 30)
            sunset = val if self._spec.field == "sunSet" else (int(raw_ss) if raw_ss is not None else 30)
            payload = {
                "sunFunSwitch": int(raw_sun) if raw_sun is not None else 1,
                "sunRise": sunrise,
                "sunSet": sunset,
            }
        else:
            payload = {self._spec.field: val}
        await self.hub.async_send_control(self.mac, payload)


class OpenGardenPumpDurationNumber(OpenGardenEntity, NumberEntity):
    """Pump on or off duration encoded inside hex pumpCycle."""

    _attr_entity_category = EntityCategory.CONFIG
    _attr_native_unit_of_measurement = UnitOfTime.MINUTES
    _attr_native_step = 1
    _attr_mode = NumberMode.BOX

    def __init__(self, hub: OpenGardenHub, mac: str, *, is_on_part: bool) -> None:
        key = "pump_on_duration" if is_on_part else "pump_off_duration"
        super().__init__(hub, mac, key)
        self._is_on_part = is_on_part
        self._attr_name = "Pump On Duration" if is_on_part else "Pump Off Duration"
        self._attr_icon = "mdi:timer-outline" if is_on_part else "mdi:timer-off-outline"
        self._attr_native_min_value = 1
        self._attr_native_max_value = 120 if is_on_part else 720

    @property
    def native_value(self) -> float | None:
        parsed = decode_pump_cycle(self.device.state.get("pumpCycle"))
        if parsed is None:
            return None
        return float(parsed[0] if self._is_on_part else parsed[1])

    async def async_set_native_value(self, value: float) -> None:
        parsed = decode_pump_cycle(self.device.state.get("pumpCycle")) or (5, 25)
        new_val = int(round(value))
        on_min = new_val if self._is_on_part else parsed[0]
        off_min = parsed[1] if self._is_on_part else new_val
        await self.hub.async_send_control(
            self.mac, {"pumpCycle": encode_pump_cycle(on_min, off_min)}
        )
