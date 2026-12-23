"""The two Family dash packages against Home Assistant's own configuration check and template engine.

All names and ids here are made up. The updater package's `sensor:` block (the `rest` platform, which needs two Python
packages this repo doesn't pin) is left out of the configuration; its value template is rendered on its own.
"""
from __future__ import annotations

import re
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker
from pytest_homeassistant_custom_component.typing import ClientSessionGenerator, WebSocketGenerator

from homeassistant.auth.const import GROUP_ID_USER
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


# v0.43: the Sonarr and Radarr addresses live in a helper's unit_of_measurement, which only an admin can change.
ADDRESS = "input_text.family_dash_{}_address"
ICONS = {"sonarr": "mdi:television-classic", "radarr": "mdi:movie-open-outline"}
NAS = "http://nas.example:8989"
NAS_2 = "http://nas.example:9999"
NAS_RADARR = "http://nas.example:7878"
OTHER = "http://other.example"
# v0.45: "Accept self-signed certificate" is the entry's pattern (SELF_SIGNED in src/arr.ts).
SELF_SIGNED = "self-signed|.*"


def helper_message(app: str, url: str | None, create: bool = False, tick: bool = False) -> dict:
    """The dashboard's create, update or clear message, field for field (saveArrEntry in src/arr.ts)."""
    head = {"type": "input_text/create"} if create else {"type": "input_text/update", "input_text_id": f"family_dash_{app}_address"}
    unit = {} if url is None else {"unit_of_measurement": url}
    pattern = {"pattern": SELF_SIGNED} if tick and url is not None else {}
    return {**head, "name": f"Family dash {app.title()} address", "icon": ICONS[app], "max": 255, **unit, **pattern}


class Arr:
    """Both packages loaded, an admin and a user in the normal Users group, and every request recorded."""

    def __init__(self, hass, mock, ws_client, client) -> None:
        self.hass, self.mock, self.ws_client, self.client = hass, mock, ws_client, client

    async def load(self) -> None:
        self.mock.get(re.compile(""), json={"version": "4.0.0"})
        self.mock.post(re.compile(""), json={})
        conf = await async_hass_config_yaml(self.hass)
        for domain in ("homeassistant", "api", "websocket_api", "scene", "input_text", "input_boolean", "rest_command"):
            assert await async_setup_component(self.hass, domain, conf), domain
        await self.hass.async_block_till_done()
        self.admin = await self.ws_client(self.hass)
        user = await self.hass.auth.async_create_user("Example user", group_ids=[GROUP_ID_USER])
        assert not user.is_admin
        refresh = await self.hass.auth.async_create_refresh_token(user, "http://example.com/app")
        self.token = self.hass.auth.async_create_access_token(refresh)
        self.user = await self.ws_client(self.hass, self.token)

    async def send(self, client, message: dict) -> dict:
        await client.send_json_auto_id(message)
        answer = await client.receive_json()
        await self.hass.async_block_till_done()
        return answer

    async def ok(self, client, message: dict) -> None:
        answer = await self.send(client, message)
        assert answer["success"], answer

    async def call(self, name: str, client=None, **data) -> bool:
        """Run a rest_command as a signed-in client runs it. False when Home Assistant refuses or fails the call."""
        message = {"type": "call_service", "domain": "rest_command", "service": name, "service_data": data, "return_response": True}
        return (await self.send(client or self.user, message))["success"]

    def sent(self) -> list[tuple[str, str]]:
        """(url, key) of each request. The mock takes any URL, but the real client refuses one that isn't http(s)."""
        return [(str(url), headers["X-Api-Key"]) for _, url, _, headers in self.mock.mock_calls if url.scheme in ("http", "https")]

    async def goes_to(self, name: str, address: str | None, **data) -> None:
        """The call sends one request, to this address with the key; None: no request at all."""
        self.mock.mock_calls.clear()
        answered = await self.call(name, **data)
        if address is None:
            assert self.sent() == [], name
        else:
            assert answered, name
            assert self.sent() == [(f"{address}/api/v3/system/status", "example")], name

    def unit(self, app: str) -> str | None:
        return self.hass.states.get(ADDRESS.format(app)).attributes.get("unit_of_measurement")


@pytest.fixture
async def arr(
    aioclient_mock: AiohttpClientMocker, hass: HomeAssistant, config: Path,
    hass_ws_client: WebSocketGenerator, hass_client: ClientSessionGenerator,
) -> Arr:
    house = Arr(hass, aioclient_mock, hass_ws_client, hass_client)
    await house.load()
    return house


@pytest.mark.parametrize(("app", "name", "first", "second"), [
    ("sonarr", "family_dash_sonarr_status", NAS, NAS_2),
    ("sonarr", "family_dash_sonarr_status_insecure", NAS, NAS_2),
    ("radarr", "family_dash_radarr_status", NAS_RADARR, NAS_2),
])
async def test_an_admin_makes_changes_and_clears_the_address(arr: Arr, app: str, name: str, first: str, second: str) -> None:
    tick = name.endswith("_insecure")  # a twin sends only with the admin's tick
    await arr.goes_to(name, None)  # no address entry: nothing is sent
    await arr.ok(arr.admin, helper_message(app, first, create=True, tick=tick))
    assert arr.unit(app) == first  # the name gave the entity the id the package reads
    await arr.goes_to(name, first)
    await arr.ok(arr.admin, helper_message(app, second, tick=tick))
    assert arr.unit(app) == second
    await arr.goes_to(name, second)
    await arr.ok(arr.admin, helper_message(app, None))
    assert arr.unit(app) is None
    await arr.goes_to(name, None)


async def test_a_normal_user_cannot_touch_the_address(arr: Arr) -> None:
    await arr.ok(arr.admin, helper_message("sonarr", NAS, create=True))
    entity = ADDRESS.format("sonarr")
    for message in (
        helper_message("sonarr", OTHER, create=True),
        helper_message("sonarr", OTHER),
        {"type": "input_text/delete", "input_text_id": "family_dash_sonarr_address"},
    ):
        answer = await arr.send(arr.user, message)
        assert not answer["success"] and answer["error"]["code"] == "unauthorized", answer
    http = await arr.client(arr.token)
    response = await http.post(f"/api/states/{entity}", json={"state": "x", "attributes": {"unit_of_measurement": OTHER}})
    assert response.status == 401
    # A user may set the state. The address is not the state.
    for service, data in (
        ("input_text.set_value", {"entity_id": entity, "value": OTHER}),
        ("scene.apply", {"entities": {entity: {"state": OTHER, "unit_of_measurement": OTHER}}}),
    ):
        domain, action = service.split(".")
        await arr.send(arr.user, {"type": "call_service", "domain": domain, "service": action, "service_data": data})
        assert arr.unit("sonarr") == NAS, service
        await arr.goes_to("family_dash_sonarr_status", NAS)


@pytest.mark.parametrize("app", ["sonarr", "radarr"])
async def test_a_twin_sends_only_after_an_admin_ticks(arr: Arr, app: str) -> None:
    plain, twin = f"family_dash_{app}_status", f"family_dash_{app}_status_insecure"
    await arr.ok(arr.admin, helper_message(app, NAS, create=True))
    await arr.goes_to(plain, NAS)
    await arr.goes_to(twin, None)
    await arr.ok(arr.admin, helper_message(app, NAS, tick=True))
    await arr.goes_to(twin, NAS)
    await arr.goes_to(plain, NAS)
    await arr.ok(arr.admin, helper_message(app, NAS))  # unticked
    await arr.goes_to(twin, None)
    await arr.goes_to(plain, NAS)


async def test_a_normal_user_cannot_open_a_twin(arr: Arr) -> None:
    await arr.ok(arr.admin, helper_message("sonarr", NAS, create=True))
    entity, twin = ADDRESS.format("sonarr"), "family_dash_sonarr_status_insecure"
    for message in (helper_message("sonarr", NAS, create=True, tick=True), helper_message("sonarr", NAS, tick=True)):
        answer = await arr.send(arr.user, message)
        assert not answer["success"] and answer["error"]["code"] == "unauthorized", answer
    http = await arr.client(arr.token)
    response = await http.post(f"/api/states/{entity}", json={"state": "x", "attributes": {"unit_of_measurement": NAS, "pattern": SELF_SIGNED}})
    assert response.status == 401
    for service, data in (
        ("input_text.set_value", {"entity_id": entity, "value": SELF_SIGNED}),
        ("scene.apply", {"entities": {entity: {"state": "x", "pattern": SELF_SIGNED, "unit_of_measurement": NAS}}}),
        ("input_boolean.turn_on", {"entity_id": "input_boolean.family_dash_sonarr_insecure"}),
    ):
        domain, action = service.split(".")
        await arr.send(arr.user, {"type": "call_service", "domain": domain, "service": action, "service_data": data})
        assert arr.hass.states.get(entity).attributes.get("pattern") is None, service
        await arr.goes_to(twin, None)
    for data in ({"pattern": SELF_SIGNED}, {"state_attr": SELF_SIGNED}, {"states": {"input_text": {"family_dash_sonarr_address": {"attributes": {"pattern": SELF_SIGNED}}}}}, {"u": NAS}):
        arr.mock.mock_calls.clear()
        await arr.call(twin, **data)
        assert arr.sent() == [], data


async def test_a_state_a_user_set_does_not_stop_the_tick(arr: Arr) -> None:
    await arr.ok(arr.admin, helper_message("sonarr", NAS, create=True))
    entity = ADDRESS.format("sonarr")
    await arr.ok(arr.user, {"type": "call_service", "domain": "input_text", "service": "set_value",
                            "service_data": {"entity_id": entity, "value": "typed by a user"}})
    assert arr.hass.states.get(entity).state == "typed by a user"
    await arr.ok(arr.admin, helper_message("sonarr", NAS, tick=True))
    await arr.goes_to("family_dash_sonarr_status_insecure", NAS)


@pytest.mark.parametrize("name", ["family_dash_sonarr_status", "family_dash_sonarr_status_insecure", "family_dash_radarr_status"])
async def test_call_data_cannot_replace_the_address(arr: Arr, name: str) -> None:
    app = name.split("_")[2]
    await arr.ok(arr.admin, helper_message(app, NAS, create=True, tick=name.endswith("_insecure")))
    fake = {"state": OTHER, "attributes": {"unit_of_measurement": OTHER}}
    states = {"input_text": {f"family_dash_{app}_address": fake}}
    for data in (
        {"u": OTHER}, {"state_attr": OTHER}, {"states": states}, {"trim": OTHER}, {"regex_replace": OTHER},
        {"u": OTHER, "state_attr": OTHER, "states": states, "trim": OTHER, "regex_replace": OTHER},
    ):
        arr.mock.mock_calls.clear()
        answered = await arr.call(name, **data)
        # To the admin's address, or the call fails. Never anywhere else.
        assert arr.sent() == ([(f"{NAS}/api/v3/system/status", "example")] if answered else []), data
