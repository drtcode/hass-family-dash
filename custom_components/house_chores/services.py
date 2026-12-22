"""Services for automations and voice (plan section 4.3).

They call the same runtime functions as the websocket commands. A call from the UI carries a
user in call.context; an automation has none, and then `by` is whatever the call gave, if anything.
"""
from __future__ import annotations

from typing import Any

try:
    import probatio as vol  # Home Assistant 2026.10 and later
except ImportError:  # older Home Assistant
    import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv

from .const import (
    DOMAIN,
    ERR_STORAGE,
    SERVICE_ADD_CHORE,
    SERVICE_COMPLETE,
    SERVICE_RESTART,
    SERVICE_SKIP,
    SERVICE_SNOOZE,
)
from .store import StoreError

ACTION_FOR = {SERVICE_COMPLETE: "done", SERVICE_SKIP: "skip", SERVICE_SNOOZE: "snooze", SERVICE_RESTART: "restart"}

CHORE_ID = {vol.Required("chore_id"): cv.string, vol.Optional("by"): cv.string}
ACT_SCHEMA = vol.Schema(CHORE_ID)
PERSON = {vol.Optional("person"): vol.Any(None, cv.string)}
COMPLETE_SCHEMA = vol.Schema({**CHORE_ID, **PERSON})
SNOOZE_SCHEMA = vol.Schema({**CHORE_ID, vol.Required("days"): vol.Coerce(int)})
ADD_SCHEMA = vol.Schema({
    vol.Required("category_id"): cv.string,
    vol.Required("where_kind"): cv.string,
    vol.Optional("where_id"): vol.Any(None, cv.string),
    vol.Required("name"): cv.string,
    vol.Optional("description"): cv.string,
    vol.Required("reset_days"): vol.Coerce(int),
    vol.Optional("show_before_days"): vol.Coerce(int),
    vol.Optional("snooze_days"): vol.Coerce(int),
    vol.Optional("fixed_schedule"): cv.boolean,
    vol.Optional("first_due"): vol.Any(None, cv.string),
    **PERSON,
    vol.Optional("by"): cv.string,
})


def _runtime(hass: HomeAssistant) -> Any:
    runtime = hass.data.get(DOMAIN)
    if runtime is None:
        raise ServiceValidationError("House chores is not set up.")
    return runtime


async def _identity(hass: HomeAssistant, call: ServiceCall) -> tuple[str | None, str | None]:
    user_id = call.context.user_id
    user = await hass.auth.async_get_user(user_id) if user_id else None
    try:
        return _runtime(hass).identity(call.data.get("by"), user.name if user else None, user_id)
    except StoreError as err:
        raise ServiceValidationError(err.message) from err


def _fail(err: StoreError) -> HomeAssistantError:
    return HomeAssistantError(err.message) if err.code == ERR_STORAGE else ServiceValidationError(err.message)


def async_register_services(hass: HomeAssistant) -> None:
    async def handle_act(call: ServiceCall) -> None:
        runtime = _runtime(hass)
        by, user_id = await _identity(hass, call)
        try:
            await runtime.act_on_chore(
                call.data["chore_id"], ACTION_FOR[call.service], by, user_id, call.data.get("days"),
                call.data.get("person"))
        except StoreError as err:
            raise _fail(err) from err

    async def handle_add(call: ServiceCall) -> dict:
        runtime = _runtime(hass)
        by, user_id = await _identity(hass, call)
        try:
            chore_id = await runtime.save_chore(dict(call.data), None, by, user_id)
        except StoreError as err:
            raise _fail(err) from err
        return {"id": chore_id}

    schemas = {SERVICE_SNOOZE: SNOOZE_SCHEMA, SERVICE_COMPLETE: COMPLETE_SCHEMA}
    for name in ACTION_FOR:
        hass.services.async_register(DOMAIN, name, handle_act, schema=schemas.get(name, ACT_SCHEMA))
    hass.services.async_register(
        DOMAIN, SERVICE_ADD_CHORE, handle_add, schema=ADD_SCHEMA, supports_response=SupportsResponse.OPTIONAL)


def async_remove_services(hass: HomeAssistant) -> None:
    for name in (*ACTION_FOR, SERVICE_ADD_CHORE):
        hass.services.async_remove(DOMAIN, name)
