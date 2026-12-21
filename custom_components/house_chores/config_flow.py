"""Config flow: one instance, no fields. Options: where the daily summary goes, and when.

The options are written through to the settings table (see ChoresRuntime.apply_options), so
the dash and the options form show the same values. Whether the summary is on is switched from
the dash by an admin, not here.
"""
from __future__ import annotations

from typing import Any

try:
    import probatio as vol  # Home Assistant 2026.10 and later
except ImportError:  # older Home Assistant
    import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TimeSelector,
)

from .const import CONF_SUMMARY_TARGETS, CONF_SUMMARY_TIME, DEFAULT_SUMMARY_TIME, DOMAIN

# notify.send_message needs an entity id, so it is not a place a summary can go.
NOT_TARGETS = {"send_message"}


class HouseChoresConfigFlow(ConfigFlow, domain=DOMAIN):
    """One House chores per Home Assistant."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        if user_input is not None:
            return self.async_create_entry(title="House chores", data={})
        return self.async_show_form(step_id="user")

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return HouseChoresOptionsFlow()


class HouseChoresOptionsFlow(OptionsFlow):
    """Notify targets and the summary time."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(data={
                CONF_SUMMARY_TARGETS: user_input.get(CONF_SUMMARY_TARGETS, []),
                CONF_SUMMARY_TIME: user_input.get(CONF_SUMMARY_TIME, DEFAULT_SUMMARY_TIME),
            })
        runtime = self.hass.data.get(DOMAIN)
        current = runtime.snapshot().get("settings", {}) if runtime else {}
        targets = sorted(
            name for name in self.hass.services.async_services_for_domain("notify") if name not in NOT_TARGETS)
        chosen = [t for t in current.get("summary_targets", []) if t in targets]
        schema = vol.Schema({
            vol.Optional(CONF_SUMMARY_TARGETS, default=chosen): SelectSelector(
                SelectSelectorConfig(options=targets, multiple=True, mode=SelectSelectorMode.DROPDOWN)),
            vol.Optional(
                CONF_SUMMARY_TIME, default=f"{current.get('summary_time', DEFAULT_SUMMARY_TIME)}:00"
            ): TimeSelector(),
        })
        return self.async_show_form(step_id="init", data_schema=schema)
