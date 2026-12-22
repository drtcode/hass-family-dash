"""The two Family dash packages against Home Assistant's own configuration check and template engine.

All names and ids here are made up. The updater package's `sensor:` block (the `rest` platform, which needs two Python
packages this repo doesn't pin) is left out of the configuration; its value template is rendered on its own.
"""
from __future__ import annotations

import re
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

from homeassistant.config import async_hass_config_yaml
from homeassistant.const import EVENT_HOMEASSISTANT_START, EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import check_config, template
from homeassistant.setup import async_setup_component
from homeassistant.util.yaml import parse_yaml

DEPLOY = Path(__file__).parents[2] / "deploy"
MARKER = re.compile(r'(unique_id: family_dash_files\n\s*state: )"([0-9a-f]{12})"')
SENSOR = "sensor.family_dash_files"
# A `template:` block of the house's own, beside the package's.
CONFIGURATION = """
homeassistant:
  packages:
    family_dash_updater: !include packages/family_dash_updater.yaml
    family_dash_arr: !include packages/family_dash_arr.yaml
template:
  - sensor:
      - name: House example
        state: "1"
"""


def updater_text() -> str:
    """The updater package as install.sh writes it."""
    return (DEPLOY / "family_dash_updater.yaml").read_text().replace("__REPO__", "owner/repo")


def marker() -> str:
    return MARKER.search(updater_text()).group(2)


def write_config(folder: Path, updater: str) -> None:
    (folder / "packages").mkdir(exist_ok=True)
    (folder / "configuration.yaml").write_text(CONFIGURATION)
    (folder / "secrets.yaml").write_text("sonarr_api_key: example\nradarr_api_key: example\n")
    (folder / "packages" / "family_dash_updater.yaml").write_text(re.sub(r"(?ms)^sensor:\n.*?(?=^\S)", "", updater))
    (folder / "packages" / "family_dash_arr.yaml").write_text((DEPLOY / "family_dash_arr.yaml").read_text())


@pytest.fixture
def config(hass: HomeAssistant, tmp_path: Path) -> Path:
    hass.config.config_dir = str(tmp_path)
    write_config(tmp_path, updater_text())
    return tmp_path


async def test_home_assistant_accepts_both_packages(hass: HomeAssistant, config: Path) -> None:
    result = await check_config.async_check_ha_config_file(hass)
    assert not result.errors
    assert not result.warnings


async def start(hass: HomeAssistant) -> None:
    """What a start of Home Assistant fires, in order."""
    hass.bus.async_fire(EVENT_HOMEASSISTANT_START)
    await hass.async_block_till_done()
    hass.set_state(CoreState.running)
    hass.bus.async_fire(EVENT_HOMEASSISTANT_STARTED)
    await hass.async_block_till_done()


async def test_the_marker_sensor_changes_only_at_a_start(hass: HomeAssistant, config: Path) -> None:
    hass.set_state(CoreState.not_running)
    assert await async_setup_component(hass, "template", await async_hass_config_yaml(hass))
    await start(hass)
    assert hass.states.get(SENSOR).state == marker()

    other = "abcabcabcabc"
    write_config(config, MARKER.sub(rf'\1"{other}"', updater_text()))
    await hass.services.async_call("template", "reload", blocking=True)
    await hass.async_block_till_done()
    assert hass.states.get(SENSOR).state == marker(), "a template reload must not look like a restart"

    hass.set_state(CoreState.not_running)
    await hass.services.async_call("template", "reload", blocking=True)
    await start(hass)
    assert hass.states.get(SENSOR).state == other


SIGNED = ["dash.js", "dash.js.sig", "ha-files.json", "ha-files.json.sig"]


def release(tag: str, names: list[str] = SIGNED, **more: bool) -> dict:
    """One release as GitHub's list answers it, with the fields the sensor reads."""
    return {"tag_name": tag, "draft": False, "prerelease": False, "assets": [{"name": n} for n in names], **more}


def offered(hass: HomeAssistant, value_json: object) -> str:
    """What the sensor says for GitHub's answer."""
    text = parse_yaml(updater_text())["sensor"][0]["value_template"]
    return template.Template(text, hass).async_render({"value_json": value_json})


@pytest.mark.parametrize(
    ("releases", "expected"),
    [
        # A newer release that waits for its signature doesn't hide the signed one before it.
        ([release("v9.10.0", ["dash.js"]), release("v9.9.9")], "v9.9.9"),
        ([release("v9.10.0", ["dash.js", "dash.js.sig"]), release("v9.9.9")], "v9.9.9"),
        ([release("v9.10.0", ["dash.js", "ha-files.json.sig"]), release("v9.9.9")], "v9.9.9"),
        # Versions compare as numbers, whatever order GitHub lists them in.
        ([release("v0.9.0"), release("v0.10.0"), release("v0.2.11")], "v0.10.0"),
        ([release("v0.10.0"), release("v0.9.0")], "v0.10.0"),
        ([release("v2.0.0", draft=True), release("v1.0.1", prerelease=True), release("v1.0.0-rc1"), release("v1.0.0\nx"), release("v0.9.0")], "v0.9.0"),
        ([release("v1.0.0", ["dash.js"]), release("v0.9.0", ["dash.js"])], "unsigned"),
        ([], "unsigned"),
        ({"message": "API rate limit exceeded", "documentation_url": "https://docs.example/limits"}, "unsigned"),
    ],
)
async def test_the_highest_signed_release_is_offered(hass: HomeAssistant, releases: object, expected: str) -> None:
    assert offered(hass, releases) == expected


@pytest.mark.parametrize("loaded", [None, "0123456789ab", "unavailable"])
async def test_the_shell_command_passes_the_loaded_marker(hass: HomeAssistant, loaded: str | None) -> None:
    if loaded:
        hass.states.async_set(SENSOR, loaded)
    assert await async_setup_component(hass, "shell_command", {"shell_command": parse_yaml(updater_text())["shell_command"]})
    process = AsyncMock()
    process.communicate.return_value = (b"ok", b"")
    process.returncode = 0
    with patch("asyncio.create_subprocess_exec", return_value=process) as run:
        await hass.services.async_call("shell_command", "family_dash_update", {"version": "v9.9.9"}, blocking=True)
    assert list(run.call_args.args) == ["python3", "/config/family_dash/update.py", loaded or "unknown", "v9.9.9"]
