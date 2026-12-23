"""Websocket commands for the dash (plan section 4.2).

Every command needs a signed-in user (Home Assistant's default); settings/update and
person/move need an admin. Identity for "who did it" comes from connection.user, never from the client, except the
free-text `by` the dash sends when a grown-up unlocked the kid-safe tablet with a PIN.
Failures go out as connection.send_error with one of the codes in const.py and a plain message.
"""
from __future__ import annotations

from typing import Any, Awaitable, Callable

try:
    import probatio as vol  # Home Assistant 2026.10 and later
except ImportError:  # older Home Assistant
    import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import (
    DOMAIN,
    ERR_NOT_FOUND,
    HISTORY_LIMIT_MAX,
    WS_ACT,
    WS_CATEGORY_SAVE,
    WS_CHORE_ARCHIVE,
    WS_CHORE_SAVE,
    WS_HISTORY,
    WS_LIST,
    WS_PERSON_MOVE,
    WS_PHOTO,
    WS_PHOTO_SAVE,
    WS_REPORT,
    WS_SETTINGS_UPDATE,
    WS_SUBSCRIBE,
    WS_UNDO,
)
from .store import StoreError

Handler = Callable[[HomeAssistant, websocket_api.ActiveConnection, dict, Any], Awaitable[None]]


def _schema(fields: dict) -> Any:
    """A command schema that ignores unknown keys (plan 4.5); HA adds `id` itself."""
    return vol.All(vol.Schema(fields, extra=vol.ALLOW_EXTRA))


def _guarded(func: Handler) -> Callable:
    """Look up the runtime, run the handler, and turn StoreError into send_error."""

    async def wrapper(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
        runtime = hass.data.get(DOMAIN)
        if runtime is None:
            connection.send_error(msg["id"], ERR_NOT_FOUND, "House chores is not set up.")
            return
        try:
            await func(hass, connection, msg, runtime)
        except StoreError as err:
            connection.send_error(msg["id"], err.code, err.message)

    return websocket_api.async_response(wrapper)


def _who(runtime: Any, connection: websocket_api.ActiveConnection, msg: dict) -> tuple[str | None, str | None]:
    user = connection.user
    return runtime.identity(msg.get("by"), getattr(user, "name", None), getattr(user, "id", None))


def async_register_commands(hass: HomeAssistant) -> None:
    for handler in (
        ws_list, ws_subscribe, ws_history, ws_report, ws_act, ws_undo, ws_chore_save,
        ws_chore_archive, ws_category_save, ws_settings_update, ws_photo, ws_photo_save,
        ws_person_move,
    ):
        websocket_api.async_register_command(hass, handler)


@websocket_api.websocket_command(_schema({vol.Required("type"): WS_LIST}))
@_guarded
async def ws_list(hass, connection, msg, runtime) -> None:
    connection.send_result(msg["id"], runtime.snapshot())


@websocket_api.websocket_command(_schema({vol.Required("type"): WS_SUBSCRIBE}))
@callback
def ws_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    runtime = hass.data.get(DOMAIN)
    if runtime is None:
        connection.send_error(msg["id"], ERR_NOT_FOUND, "House chores is not set up.")
        return

    @callback
    def forward(snapshot: dict) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], snapshot))

    connection.subscriptions[msg["id"]] = runtime.subscribe(forward)
    connection.send_result(msg["id"])
    forward(runtime.snapshot())


@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_HISTORY,
    vol.Required("since"): str,
    vol.Optional("until"): str,
    vol.Optional("chore_id"): str,
    vol.Optional("limit"): vol.All(int, vol.Range(min=1, max=HISTORY_LIMIT_MAX)),
}))
@_guarded
async def ws_history(hass, connection, msg, runtime) -> None:
    items = await runtime.history(msg["since"], msg.get("until"), msg.get("chore_id"), msg.get("limit"))
    connection.send_result(msg["id"], {"items": items})


@websocket_api.websocket_command(_schema({vol.Required("type"): WS_REPORT, vol.Required("days"): int}))
@_guarded
async def ws_report(hass, connection, msg, runtime) -> None:
    connection.send_result(msg["id"], await runtime.report(msg["days"]))


@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_ACT,
    vol.Required("occurrence_id"): str,
    vol.Required("action"): str,
    vol.Optional("days"): int,
    vol.Optional("by"): vol.Any(str, None),
    vol.Optional("person"): object,  # checked by the runtime, so a bad one gets plain words
}))
@_guarded
async def ws_act(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    action_id = await runtime.act(
        msg["occurrence_id"], msg["action"], by, user_id, msg.get("days"), msg.get("person"))
    connection.send_result(msg["id"], {"action_id": action_id, "snapshot": runtime.snapshot()})


@websocket_api.websocket_command(_schema({vol.Required("type"): WS_UNDO, vol.Required("action_id"): vol.All(int, vol.Range(min=0, max=2**63 - 1))}))
@_guarded
async def ws_undo(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    await runtime.undo(msg["action_id"], by, user_id)
    connection.send_result(msg["id"], {"snapshot": runtime.snapshot()})


# The chore and category ids travel as chore_id / category_id, not `id`: Home Assistant's websocket
# client overwrites a command's `id` with the message number, so a payload `id` never arrives.
@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_CHORE_SAVE,
    vol.Optional("chore_id"): str,
    vol.Optional("by"): vol.Any(str, None),
}))
@_guarded
async def ws_chore_save(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    chore_id = await runtime.save_chore(msg, msg.get("chore_id"), by, user_id)
    connection.send_result(msg["id"], {"id": chore_id, "snapshot": runtime.snapshot()})


@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_CHORE_ARCHIVE,
    vol.Required("chore_id"): str,
    vol.Optional("by"): vol.Any(str, None),
}))
@_guarded
async def ws_chore_archive(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    await runtime.archive_chore(msg["chore_id"], by, user_id)
    connection.send_result(msg["id"], {"snapshot": runtime.snapshot()})


@websocket_api.websocket_command(_schema({vol.Required("type"): WS_PHOTO, vol.Required("chore_id"): str}))
@_guarded
async def ws_photo(hass, connection, msg, runtime) -> None:
    connection.send_result(msg["id"], await runtime.photo(msg["chore_id"]))


@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_PHOTO_SAVE,
    vol.Required("chore_id"): str,
    vol.Required("data"): object,  # base64 text or null; logic.validate_photo checks it
    vol.Optional("by"): vol.Any(str, None),
}))
@_guarded
async def ws_photo_save(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    ver = await runtime.save_photo(msg["chore_id"], msg["data"], by, user_id)
    connection.send_result(msg["id"], {"photo": ver, "snapshot": runtime.snapshot()})


@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_CATEGORY_SAVE,
    vol.Optional("category_id"): str,
    vol.Optional("name"): vol.Any(str, None),
    vol.Optional("icon"): vol.Any(str, None),
    vol.Optional("sort"): vol.Any(vol.All(int, vol.Range(min=0, max=2**31 - 1)), None),
}))
@_guarded
async def ws_category_save(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    category_id = await runtime.save_category(msg, msg.get("category_id"), by, user_id)
    connection.send_result(msg["id"], {"id": category_id, "snapshot": runtime.snapshot()})


@websocket_api.require_admin
@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_SETTINGS_UPDATE,
    vol.Optional("summary_enabled"): bool,
    vol.Optional("summary_time"): str,
}))
@_guarded
async def ws_settings_update(hass, connection, msg, runtime) -> None:
    await runtime.update_settings(msg)
    connection.send_result(msg["id"], {"snapshot": runtime.snapshot()})


@websocket_api.require_admin
@websocket_api.websocket_command(_schema({
    vol.Required("type"): WS_PERSON_MOVE,
    vol.Required("from_person"): object,  # both checked by the runtime, so a bad one gets plain words
    vol.Required("to_person"): object,
}))
@_guarded
async def ws_person_move(hass, connection, msg, runtime) -> None:
    by, user_id = _who(runtime, connection, msg)
    chores, done = await runtime.move_person(msg["from_person"], msg["to_person"], by, user_id)
    connection.send_result(msg["id"], {"chores": chores, "done": done, "snapshot": runtime.snapshot()})
