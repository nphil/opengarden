"""Config flow for OpenGarden."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .const import (
    CONF_HTTP_MODE,
    CONF_HTTP_PORT,
    CONF_REVERT_STOCK_CA,
    CONF_TLS_PORT,
    CONF_VERSION_CODE,
    DEFAULT_HTTP_PORT,
    DEFAULT_TLS_PORT,
    DEFAULT_VERSION_CODE,
    DOMAIN,
    HTTP_MODE_AUTO,
    HTTP_MODE_DISABLED,
    HTTP_MODE_HA_HTTP,
    HTTP_MODE_STANDALONE,
)

_HTTP_MODE_SELECTOR = SelectSelector(
    SelectSelectorConfig(
        options=[
            SelectOptionDict(value=HTTP_MODE_AUTO, label="Auto (use HA port 80 if available)"),
            SelectOptionDict(value=HTTP_MODE_HA_HTTP, label="Home Assistant HTTP server"),
            SelectOptionDict(value=HTTP_MODE_STANDALONE, label="Standalone HTTP port"),
            SelectOptionDict(value=HTTP_MODE_DISABLED, label="Disabled"),
        ],
        mode=SelectSelectorMode.DROPDOWN,
    )
)


def _build_schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(
                CONF_TLS_PORT, default=defaults.get(CONF_TLS_PORT, DEFAULT_TLS_PORT)
            ): vol.All(vol.Coerce(int), vol.Range(min=1, max=65535)),
            vol.Required(
                CONF_HTTP_MODE, default=defaults.get(CONF_HTTP_MODE, HTTP_MODE_AUTO)
            ): _HTTP_MODE_SELECTOR,
            vol.Required(
                CONF_HTTP_PORT, default=defaults.get(CONF_HTTP_PORT, DEFAULT_HTTP_PORT)
            ): vol.All(vol.Coerce(int), vol.Range(min=1, max=65535)),
            vol.Required(
                CONF_VERSION_CODE,
                default=defaults.get(CONF_VERSION_CODE, DEFAULT_VERSION_CODE),
            ): vol.All(vol.Coerce(int), vol.Range(min=1)),
            vol.Required(
                CONF_REVERT_STOCK_CA,
                default=defaults.get(CONF_REVERT_STOCK_CA, False),
            ): bool,
        }
    )


class OpenGardenConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle a config flow for OpenGarden."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Handle the initial step."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()

        if user_input is not None:
            return self.async_create_entry(
                title="OpenGarden",
                data={},
                options=user_input,
            )

        return self.async_show_form(
            step_id="user",
            data_schema=_build_schema({}),
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Return the options flow handler."""
        return OpenGardenOptionsFlow()


class OpenGardenOptionsFlow(OptionsFlow):
    """Handle OpenGarden options."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Manage OpenGarden hub options."""
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)

        current = {**self.config_entry.data, **self.config_entry.options}
        return self.async_show_form(
            step_id="init",
            data_schema=_build_schema(current),
        )
