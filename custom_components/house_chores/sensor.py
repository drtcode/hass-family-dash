"""Two sensors: how many chores are overdue, and how many are due today.

They count what the dash shows as visible (a snoozed chore is not counted), and they update
after every change and at midnight. The chores attribute lists up to 20 names with their due
dates; no room or floor ids go in attributes.
"""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN
from .report import classify

MAX_LISTED = 20


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    runtime = hass.data[DOMAIN]
    async_add_entities([
        ChoreCountSensor(runtime, "overdue", "Overdue", "overdue"),
        ChoreCountSensor(runtime, "due_today", "Due today", "today"),
    ])


class ChoreCountSensor(SensorEntity):
    """Count of visible chores in one bucket."""

    # Chore names stay in house_chores.db only; the recorder keeps the counts, not a second copy of the names.
    _unrecorded_attributes = frozenset({"chores"})
    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_icon = "mdi:broom"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_device_info = DeviceInfo(
        identifiers={(DOMAIN, DOMAIN)}, name="House chores", entry_type=DeviceEntryType.SERVICE)

    def __init__(self, runtime: Any, key: str, name: str, bucket: str) -> None:
        self._runtime = runtime
        self._bucket = bucket
        self._attr_name = name
        self._attr_unique_id = f"{DOMAIN}_{key}"

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self._runtime.add_listener(self._changed))

    @callback
    def _changed(self) -> None:
        self.async_write_ha_state()

    def _items(self) -> list[dict]:
        if not self._runtime.data:
            return []
        return [i for i in classify(self._runtime.data) if i["bucket"] == self._bucket]

    @property
    def native_value(self) -> int:
        return len(self._items())

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"chores": [{"id": i["id"], "name": i["name"], "due": i["due"]} for i in self._items()[:MAX_LISTED]]}
