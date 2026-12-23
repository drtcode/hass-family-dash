"""House chores: a small chore list with history, for the family dashboard's Rooms screen.

This file sets the integration up and holds the runtime: it owns the store, bumps `rev` after
every change, pushes snapshots to subscribers (debounced), keeps the sensors current, rolls
the date over at midnight and sends the optional daily summary. The websocket commands and the
services are thin: they call the runtime, which calls the store in the executor.

Everything about "today" comes from Home Assistant's configured time zone (dt_util.now()), so
the dash, the sensors and the summary all agree on the date.
"""
from __future__ import annotations

import base64
import logging
import uuid
from datetime import date, datetime
from typing import Any, Callable

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import floor_registry as fr
from homeassistant.helpers.event import async_call_later, async_track_time_change
from homeassistant.util import dt as dt_util

from .const import (
    ACTIONS,
    CONF_SUMMARY_TARGETS,
    CONF_SUMMARY_TIME,
    DB_FILE,
    DOMAIN,
    ERR_INVALID,
    ERR_NOT_FOUND,
    EVENT_UPDATED,
    PUSH_DEBOUNCE,
    REPORT_DAYS,
)
from .logic import (
    clean_by,
    validate_category,
    validate_first_due,
    validate_input,
    validate_move,
    validate_person,
    validate_photo,
    validate_snooze_days,
    validate_time,
)
from .report import build_report, classify, first_name, period_start, summary_message
from .store import ChoreStore, StoreError

_LOGGER = logging.getLogger(__name__)

PLATFORMS = [Platform.SENSOR]
WS_FLAG = f"{DOMAIN}_ws_registered"


def invalid(err: ValueError) -> StoreError:
    """Turn a logic.py ValueError(field, message) into the `invalid` error the dash shows."""
    message = err.args[1] if len(err.args) > 1 else str(err)
    return StoreError(ERR_INVALID, message)


class ChoresRuntime:
    """The live side of the integration. One per config entry (there is only ever one)."""

    def __init__(self, hass: HomeAssistant, store: ChoreStore) -> None:
        self.hass = hass
        self.store = store
        self.rev = 0
        # A new id each time the integration starts: `rev` starts again at 0 then, so the dash tells a restart from a late answer by this.
        self.boot = uuid.uuid4().hex
        self.data: dict = {}
        self._subscribers: set[Callable[[dict], None]] = set()
        self._listeners: set[Callable[[], None]] = set()
        self._push_cancel: CALLBACK_TYPE | None = None
        self._unsubs: list[CALLBACK_TYPE] = []
        self._summary_cancel: CALLBACK_TYPE | None = None

    # ---- lifecycle -----------------------------------------------------------------------

    async def async_start(self, options: dict) -> None:
        await self.hass.async_add_executor_job(self.store.init, dt_util.utcnow())
        if options:
            await self.apply_options(options, notify=False)
        await self._reload()
        self._unsubs.append(
            async_track_time_change(self.hass, self._midnight, hour=0, minute=0, second=5)
        )
        self._arm_summary()

    @callback
    def async_stop(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        for cancel in (self._push_cancel, self._summary_cancel):
            if cancel is not None:
                cancel()
        self._push_cancel = self._summary_cancel = None
        self._subscribers.clear()
        self._listeners.clear()

    # ---- state ---------------------------------------------------------------------------

    def today(self) -> date:
        """The only today: the date in Home Assistant's configured time zone."""
        return dt_util.now().date()

    async def _reload(self) -> None:
        snapshot = await self.hass.async_add_executor_job(self.store.snapshot, self.today())
        self.rev += 1
        self.data = {**snapshot, "rev": self.rev, "boot": self.boot}

    def snapshot(self) -> dict:
        return self.data

    async def _changed(self) -> None:
        """After every change: new snapshot, bus event, sensors, debounced push."""
        await self._reload()
        self.hass.bus.async_fire(EVENT_UPDATED, {"rev": self.rev})
        self._notify_listeners()
        self._schedule_push()

    def _notify_listeners(self) -> None:
        for listener in list(self._listeners):
            listener()

    @callback
    def add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        self._listeners.add(listener)
        return lambda: self._listeners.discard(listener)

    @callback
    def subscribe(self, cb: Callable[[dict], None]) -> CALLBACK_TYPE:
        self._subscribers.add(cb)
        return lambda: self._subscribers.discard(cb)

    @callback
    def _schedule_push(self) -> None:
        if self._push_cancel is None:
            self._push_cancel = async_call_later(self.hass, PUSH_DEBOUNCE, self._push)

    @callback
    def _push(self, _now: datetime) -> None:
        self._push_cancel = None
        for cb in list(self._subscribers):
            cb(self.data)

    @callback
    def _midnight(self, _now: datetime) -> None:
        """Buckets change at midnight with no data change."""
        self.hass.async_create_task(self._changed(), "house_chores midnight")

    # ---- identity ------------------------------------------------------------------------

    @staticmethod
    def identity(by: Any, user_name: str | None, user_id: str | None) -> tuple[str | None, str | None]:
        """`by` as given (free text), else the HA user's name; the user id always comes from HA."""
        try:
            given = clean_by(by)
        except ValueError as err:
            raise invalid(err) from None
        name = given or ((user_name or "").strip()[:60] or None)
        return name, user_id

    # ---- commands (shared by websocket and services) -------------------------------------

    def _registry_ids(self) -> tuple[set[str], set[str]]:
        return set(ar.async_get(self.hass).areas), set(fr.async_get(self.hass).floors)

    async def _run(self, func: Callable, *args: Any) -> Any:
        return await self.hass.async_add_executor_job(func, *args)

    async def act(self, occurrence_id: str, action: str, by: str | None, user_id: str | None,
                  days: Any = None, person: Any = None) -> int:
        if action not in ACTIONS:
            raise StoreError(ERR_INVALID, "That action is not known.")
        if days is not None and action == "snooze":
            try:
                days = validate_snooze_days(days)
            except ValueError as err:
                raise invalid(err) from None
        try:  # only a done counts for someone; the other actions ignore `person`, even a bad one
            person = validate_person(person) if action == "done" else None
        except ValueError as err:
            raise invalid(err) from None
        action_id = await self._run(
            self.store.act, occurrence_id, action, self.today(), dt_util.utcnow(), by, user_id,
            days if action == "snooze" else None, person)
        await self._changed()
        return action_id

    async def act_on_chore(self, chore_id: str, action: str, by: str | None, user_id: str | None,
                           days: Any = None, person: Any = None) -> int:
        occ_id = await self._run(self.store.open_occurrence_id, chore_id)
        if occ_id is None:
            raise StoreError(ERR_NOT_FOUND, "That chore is no longer there.")
        return await self.act(occ_id, action, by, user_id, days, person)

    async def undo(self, action_id: int, by: str | None, user_id: str | None) -> None:
        await self._run(self.store.undo, action_id, dt_util.utcnow(), by, user_id)
        await self._changed()

    async def save_chore(self, raw: dict, chore_id: str | None, by: str | None, user_id: str | None) -> str:
        areas, floors = self._registry_ids()
        try:
            fields = validate_input(raw, areas, floors)
        except ValueError as err:
            raise invalid(err) from None
        today = self.today()
        first_due = next_due = None
        try:
            if chore_id is None:  # a new chore takes first_due; an edit ignores it
                first_due = validate_first_due(raw.get("first_due"), today)
            else:  # an edit may move the open occurrence with next_due (Manage chores' Next due)
                next_due = validate_first_due(raw.get("next_due"), today, "next_due")
        except ValueError as err:
            raise invalid(err) from None
        saved = await self._run(
            self.store.save_chore, fields, chore_id, today, dt_util.utcnow(), by, user_id, first_due, next_due)
        await self._changed()
        return saved

    async def move_person(self, from_person: Any, to_person: Any, by: str | None,
                          user_id: str | None) -> tuple[int, int]:
        """A name-only person's chores and streak, to their new Home Assistant person."""
        try:
            from_person, to_person = validate_move(from_person, to_person)
        except ValueError as err:
            raise invalid(err) from None
        if self.hass.states.get(to_person) is None:
            raise StoreError(ERR_INVALID, "That person is no longer in Home Assistant.")
        moved = await self._run(self.store.move_person, from_person, to_person, dt_util.utcnow(), by, user_id)
        await self._changed()
        return moved

    async def archive_chore(self, chore_id: str, by: str | None, user_id: str | None) -> None:
        await self._run(self.store.archive_chore, chore_id, self.today(), dt_util.utcnow(), by, user_id)
        await self._changed()

    async def photo(self, chore_id: str) -> dict:
        """The one way the picture leaves the database: asked for by a signed-in user."""
        ver, data = await self._run(self.store.photo, chore_id)
        return {"photo": ver, "data": base64.b64encode(data).decode("ascii")}

    async def save_photo(self, chore_id: str, data: Any, by: str | None, user_id: str | None) -> str | None:
        try:
            raw = validate_photo(data)
        except ValueError as err:
            raise invalid(err) from None
        ver = await self._run(self.store.save_photo, chore_id, raw, dt_util.utcnow(), by, user_id)
        await self._changed()
        return ver

    async def save_category(self, raw: dict, category_id: str | None, by: str | None,
                            user_id: str | None) -> str:
        try:
            fields = validate_category(raw)
        except ValueError as err:
            raise invalid(err) from None
        saved = await self._run(self.store.save_category, fields, category_id, dt_util.utcnow(), by, user_id)
        await self._changed()
        return saved

    async def update_settings(self, raw: dict) -> None:
        changes: dict[str, Any] = {}
        try:
            if "summary_enabled" in raw:
                if not isinstance(raw["summary_enabled"], bool):
                    raise ValueError("summary_enabled", "The daily summary is on or off.")
                changes["summary_enabled"] = raw["summary_enabled"]
            if "summary_time" in raw:
                changes["summary_time"] = validate_time(raw["summary_time"])
        except ValueError as err:
            raise invalid(err) from None
        if changes:
            await self._run(self.store.update_settings, changes)
        await self._changed()
        self._arm_summary()

    async def apply_options(self, options: dict, notify: bool = True) -> None:
        """Options flow values go to the settings table, so the dash sees the same ones."""
        changes: dict[str, Any] = {}
        if CONF_SUMMARY_TARGETS in options:
            changes["summary_targets"] = [t for t in options[CONF_SUMMARY_TARGETS] if isinstance(t, str)]
        if CONF_SUMMARY_TIME in options:
            try:
                changes["summary_time"] = validate_time(options[CONF_SUMMARY_TIME])
            except ValueError:
                _LOGGER.warning("Ignoring a summary time that is not HH:MM")
        if changes:
            await self._run(self.store.update_settings, changes)
        if notify:
            await self._changed()
            self._arm_summary()

    async def history(self, since: str, until: str | None, chore_id: str | None, limit: int | None) -> list[dict]:
        try:
            return await self._run(self.store.history, since, until, chore_id, limit)
        except ValueError as err:
            raise invalid(err) from None

    async def report(self, days: int) -> dict:
        if days not in REPORT_DAYS:
            raise StoreError(ERR_INVALID, "Pick 30, 90 or 365 days.")
        today = self.today()
        since = period_start(today, days).isoformat()
        closed, opened = await self._run(self.store.report_rows, since)
        recent = await self._run(self.store.history, since, None, None, 12)
        return build_report(days, today, closed, opened, recent)

    # ---- daily summary -------------------------------------------------------------------

    @callback
    def _arm_summary(self) -> None:
        if self._summary_cancel is not None:
            self._summary_cancel()
            self._summary_cancel = None
        raw = self.data.get("settings", {}).get("summary_time", "08:00")
        try:
            hour, minute = (int(p) for p in validate_time(raw).split(":"))
        except ValueError:
            return
        self._summary_cancel = async_track_time_change(
            self.hass, self._send_summary, hour=hour, minute=minute, second=0)

    @callback
    def _send_summary(self, _now: datetime) -> None:
        self.hass.async_create_task(self._summary(), "house_chores summary")

    async def _summary(self) -> None:
        await self._reload()  # today may have rolled since the last change
        settings = self.data["settings"]
        if not settings["summary_enabled"] or not settings["summary_targets"]:
            return
        items = classify(self.data)
        names = {}
        for key in {i["person"] for i in items if i["person"]}:
            state = self.hass.states.get(key) if key.startswith("person.") else None
            names[key] = first_name(key, state.attributes.get("friendly_name") if state else None)
        message = summary_message(items, names)
        if message is None:
            return
        for target in settings["summary_targets"]:
            try:
                await self.hass.services.async_call(
                    "notify", target, {"title": "Chores", "message": message}, blocking=True)
            except HomeAssistantError as err:  # a missing or failing target must not stop the others
                _LOGGER.warning("Chore summary could not be sent to notify.%s: %s", target, err)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Open the store, register the commands and services once, start the sensors."""
    from .services import async_register_services
    from .websocket_api import async_register_commands

    store = ChoreStore(hass.config.path(DB_FILE))
    runtime = ChoresRuntime(hass, store)
    try:
        await runtime.async_start(dict(entry.options))
    except StoreError as err:
        raise HomeAssistantError(err.message) from err
    hass.data[DOMAIN] = runtime
    if not hass.data.get(WS_FLAG):
        hass.data[WS_FLAG] = True
        async_register_commands(hass)
    async_register_services(hass)
    entry.async_on_unload(entry.add_update_listener(_options_updated))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def _options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    runtime: ChoresRuntime | None = hass.data.get(DOMAIN)
    if runtime is not None:
        await runtime.apply_options(dict(entry.options))


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    from .services import async_remove_services

    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        runtime: ChoresRuntime = hass.data.pop(DOMAIN)
        runtime.async_stop()
        async_remove_services(hass)
    return unloaded
