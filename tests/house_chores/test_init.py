"""The integration inside a test Home Assistant: setup, websocket commands, services, sensors,
midnight, the daily summary, the options flow and a time zone with a DST change."""
from __future__ import annotations

import base64
from datetime import timedelta

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import floor_registry as fr
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
    async_mock_service,
)

try:
    import probatio as vol
except ImportError:
    import voluptuous as vol

from custom_components.house_chores.const import DOMAIN, EVENT_UPDATED, PHOTO_MAX

TZ = "America/Chicago"


@pytest.fixture
async def setup(hass: HomeAssistant, tmp_path, freezer):
    """Set up the integration at Mon 2026-01-05 10:00 local time, with a made-up kitchen and floor."""
    hass.config.config_dir = str(tmp_path)
    await hass.config.async_set_time_zone(TZ)
    freezer.move_to("2026-01-05 16:00:00+00:00")  # 10:00 in Chicago
    areas = ar.async_get(hass)
    kitchen = areas.async_create("Kitchen Example")
    floor = fr.async_get(hass).async_create("Main Example")
    entry = MockConfigEntry(domain=DOMAIN, title="House chores")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    yield {"entry": entry, "kitchen": kitchen.id, "floor": floor.floor_id, "areas": areas}
    if entry.state.recoverable or entry.state.value == "loaded":
        await hass.config_entries.async_unload(entry.entry_id)
        await hass.async_block_till_done()


async def call(client, type_, **payload):
    await client.send_json_auto_id({"type": f"{DOMAIN}/{type_}", **payload})
    return await client.receive_json()


def chore_payload(ctx, **changes):
    return {"category_id": "cleaning", "where_kind": "area", "where_id": ctx["kitchen"], "name": "Wipe bench",
            "description": "", "reset_days": 7, "show_before_days": 0, "snooze_days": 0, "fixed_schedule": False,
            **changes}


async def add_chore(client, ctx, **changes):
    res = await call(client, "chore/save", **chore_payload(ctx, **changes))
    assert res["success"], res
    return res["result"]["id"], res["result"]["snapshot"]


# ---- setup, unload, config flow --------------------------------------------------------------


async def test_setup_and_unload(hass, setup):
    entry = setup["entry"]
    assert entry.state.value == "loaded"
    assert DOMAIN in hass.data
    for name in ("complete", "skip", "snooze", "restart_schedule", "add_chore"):
        assert hass.services.has_service(DOMAIN, name)
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert DOMAIN not in hass.data
    assert not hass.services.has_service(DOMAIN, "complete")
    assert await hass.config_entries.async_setup(entry.entry_id)  # and it comes back
    await hass.async_block_till_done()
    assert hass.services.has_service(DOMAIN, "complete")


async def test_database_lives_in_the_config_folder(hass, setup, tmp_path):
    assert (tmp_path / "house_chores.db").exists()


async def test_config_flow_is_single_instance(hass, tmp_path):
    hass.config.config_dir = str(tmp_path)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] == "form"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] == "create_entry"
    await hass.async_block_till_done()
    again = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert (again["type"], again["reason"]) == ("abort", "single_instance_allowed")
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()


# ---- websocket ---------------------------------------------------------------------------------


async def test_list_returns_a_snapshot(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    res = await call(client, "list")
    snap = res["result"]
    assert snap["today"] == "2026-01-05"
    assert [c["id"] for c in snap["categories"]] == ["cleaning", "maintenance", "yard"]
    assert snap["chores"] == [] and snap["open"] == [] and snap["rev"] >= 1
    assert set(snap["settings"]) == {"summary_enabled", "summary_time", "summary_targets"}


async def test_snapshot_has_a_boot_id_that_stays_while_rev_moves(hass, setup, hass_ws_client):
    # The dash tells a restart (rev starts again at 0) from a late answer by this id.
    client = await hass_ws_client(hass)
    first = (await call(client, "list"))["result"]
    assert isinstance(first["boot"], str) and len(first["boot"]) == 32
    await add_chore(client, setup)
    second = (await call(client, "list"))["result"]
    assert second["rev"] > first["rev"] and second["boot"] == first["boot"]


async def test_chore_save_edit_and_validation(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, snap = await add_chore(client, setup)
    assert snap["chores"][0]["name"] == "Wipe bench" and snap["open"][0]["due"] == "2026-01-12"
    # edit by chore_id, with an unknown key ignored
    res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, name="Wipe all benches", surprise=1))
    assert res["success"] and res["result"]["id"] == cid
    assert res["result"]["snapshot"]["chores"][0]["name"] == "Wipe all benches"
    for changes in ({"name": " "}, {"reset_days": 0}, {"where_id": "no_such_area"}, {"where_kind": "floor", "where_id": setup["kitchen"]},
                    {"where_kind": "house", "where_id": setup["kitchen"]}, {"category_id": "no_such_category"},
                    {"show_before_days": 7}):
        res = await call(client, "chore/save", **chore_payload(setup, **changes))
        assert not res["success"] and res["error"]["code"] == "invalid", changes
        assert res["error"]["message"]
    ok = await call(client, "chore/save", **chore_payload(setup, where_kind="floor", where_id=setup["floor"], name="Mop"))
    assert ok["success"]
    ok = await call(client, "chore/save", **chore_payload(setup, where_kind="house", where_id=None, name="Gutters"))
    assert ok["success"]
    res = await call(client, "chore/save", chore_id="missing", **chore_payload(setup))
    assert res["error"]["code"] == "not_found"


async def test_first_due_on_a_new_chore_by_websocket(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)  # today is Mon 2026-01-05
    expect = {"2025-10-02": "2025-10-02", "2026-01-05": "2026-01-05", "2026-07-04": "2026-07-04"}
    for given, due in expect.items():
        cid, snap = await add_chore(client, setup, name=f"Filter {given}", first_due=given)
        assert next(o for o in snap["open"] if o["chore_id"] == cid)["due"] == due
    # absent or null: today + every N days, as before
    cid, snap = await add_chore(client, setup, name="Plain")
    assert next(o for o in snap["open"] if o["chore_id"] == cid)["due"] == "2026-01-12"
    cid, snap = await add_chore(client, setup, name="Null", first_due=None)
    assert next(o for o in snap["open"] if o["chore_id"] == cid)["due"] == "2026-01-12"
    # the edge of the ten-year window is fine, one day past it is not
    await add_chore(client, setup, name="Far", first_due="2036-01-03")
    await add_chore(client, setup, name="Long ago", first_due="2016-01-08")
    count = len(hass.data[DOMAIN].snapshot()["chores"])
    for bad in ("2036-01-04", "2016-01-07", "2026-13-01", "yesterday", "5/1/2026", "", 20260105, True, ["2026-01-05"]):
        res = await call(client, "chore/save", **chore_payload(setup, name="Nope", first_due=bad))
        assert not res["success"] and res["error"]["code"] == "invalid", bad
        assert "First due must be a date like 2026-10-02" in res["error"]["message"]
    assert len(hass.data[DOMAIN].snapshot()["chores"]) == count  # nothing was written


async def test_first_due_is_ignored_on_an_edit(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, _ = await add_chore(client, setup, first_due="2025-12-20")
    for given in ("2030-01-01", "not a date"):  # even a bad value does not matter on an edit
        res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, name="Renamed", first_due=given))
        assert res["success"], given
        snap = res["result"]["snapshot"]
        assert snap["chores"][0]["name"] == "Renamed"
        assert next(o for o in snap["open"] if o["chore_id"] == cid)["due"] == "2025-12-20"


async def test_a_past_first_due_is_overdue_and_a_future_one_respects_show_before(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    await add_chore(client, setup, name="Filter", reset_days=182, show_before_days=14, first_due="2025-10-02")
    await add_chore(client, setup, name="Later", reset_days=30, show_before_days=3, first_due="2026-01-20")
    await add_chore(client, setup, name="Soon", reset_days=30, show_before_days=3, first_due="2026-01-07")
    await hass.async_block_till_done()
    overdue = hass.states.get("sensor.house_chores_overdue")
    assert overdue.state == "1" and overdue.attributes["chores"][0]["name"] == "Filter"
    assert overdue.attributes["chores"][0]["due"] == "2025-10-02"
    assert hass.states.get("sensor.house_chores_due_today").state == "0"
    # "Soon" shows early (due in 2 days, 3 days of notice) and "Later" is hidden: same rule as ever
    from custom_components.house_chores import logic as lg
    from datetime import date
    today = date(2026, 1, 5)
    assert lg.bucket(today, date(2025, 10, 2), 14, None) == "overdue"
    assert lg.bucket(today, date(2026, 1, 7), 3, None) == "soon"
    assert lg.bucket(today, date(2026, 1, 20), 3, None) == "later"
    # snoozing an overdue chore still works from its old due date
    filter_id = overdue.attributes["chores"][0]["id"]
    await hass.services.async_call(DOMAIN, "snooze", {"chore_id": filter_id, "days": 3}, blocking=True)
    await hass.async_block_till_done()
    assert hass.states.get("sensor.house_chores_overdue").state == "0"


async def test_area_deleted_after_save_keeps_the_chore(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, _ = await add_chore(client, setup)
    setup["areas"].async_delete(setup["kitchen"])
    snap = (await call(client, "list"))["result"]
    assert [c["id"] for c in snap["chores"]] == [cid]
    assert snap["chores"][0]["where_id"] == setup["kitchen"]


async def test_act_done_skip_snooze_restart_undo(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, snap = await add_chore(client, setup)
    occ = snap["open"][0]["id"]
    res = await call(client, "act", occurrence_id=occ, action="snooze", days=3)
    assert res["success"]
    assert res["result"]["snapshot"]["open"][0]["snoozed_until"] == "2026-01-15"
    undo = await call(client, "undo", action_id=res["result"]["action_id"])
    assert undo["success"] and undo["result"]["snapshot"]["open"][0]["snoozed_until"] is None
    res = await call(client, "act", occurrence_id=occ, action="restart")
    assert res["success"] and res["result"]["snapshot"]["open"][0]["due"] == "2026-01-12"
    res = await call(client, "act", occurrence_id=occ, action="done")
    assert res["success"]
    new_occ = res["result"]["snapshot"]["open"][0]
    assert new_occ["id"] != occ and new_occ["due"] == "2026-01-12"
    # the closed occurrence can't be acted on again
    again = await call(client, "act", occurrence_id=occ, action="done")
    assert again["error"]["code"] == "not_open"
    res = await call(client, "act", occurrence_id=new_occ["id"], action="skip")
    assert res["success"]
    late = await call(client, "undo", action_id=res["result"]["action_id"] + 1000)
    assert late["error"]["code"] == "undo_expired"
    bad = await call(client, "act", occurrence_id=new_occ["id"], action="snooze", days=0)
    assert bad["error"]["code"] == "invalid"
    missing = await call(client, "act", occurrence_id="nope", action="done")
    assert missing["error"]["code"] == "not_found"
    assert cid


async def test_undo_expires_after_120_seconds(hass, setup, hass_ws_client, freezer):
    client = await hass_ws_client(hass)
    _, snap = await add_chore(client, setup)
    res = await call(client, "act", occurrence_id=snap["open"][0]["id"], action="done")
    freezer.tick(timedelta(seconds=121))
    undo = await call(client, "undo", action_id=res["result"]["action_id"])
    assert not undo["success"] and undo["error"]["code"] == "undo_expired"


async def test_who_did_it_is_the_ha_user_unless_by_is_given(hass, setup, hass_ws_client, hass_admin_user):
    client = await hass_ws_client(hass)
    _, snap = await add_chore(client, setup)
    a = await call(client, "act", occurrence_id=snap["open"][0]["id"], action="done")
    hist = (await call(client, "history", since="2026-01-01"))["result"]["items"]
    assert hist[0]["by"] == hass_admin_user.name
    new_occ = a["result"]["snapshot"]["open"][0]["id"]
    await call(client, "act", occurrence_id=new_occ, action="done", by="Robin")
    hist = (await call(client, "history", since="2026-01-01"))["result"]["items"]
    assert hist[0]["by"] == "Robin"
    too_long = await call(client, "act", occurrence_id="x", action="done", by="x" * 61)
    assert too_long["error"]["code"] == "invalid"
    # the user id always comes from the connection
    store = hass.data[DOMAIN].store
    import sqlite3
    con = sqlite3.connect(store.path)
    ids = {r[0] for r in con.execute("SELECT closed_user FROM occurrences WHERE state = 'done'")}
    con.close()
    assert ids == {hass_admin_user.id}


async def test_history_and_report(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    _, snap = await add_chore(client, setup)
    await call(client, "act", occurrence_id=snap["open"][0]["id"], action="done", by="Robin")
    res = await call(client, "history", since="2026-01-01", limit=5)
    assert [i["state"] for i in res["result"]["items"]] == ["done"]
    assert (await call(client, "history", since="nope"))["error"]["code"] == "invalid"
    assert not (await call(client, "history", since="2026-01-01", limit=5000))["success"]
    rep = (await call(client, "report", days=30))["result"]
    assert (rep["done"], rep["on_time"], rep["since"], rep["today"]) == (1, 1, "2025-12-07", "2026-01-05")
    assert rep["who"] == [{"by": "Robin", "done": 1}] and len(rep["history"]) == 1
    assert (await call(client, "report", days=7))["error"]["code"] == "invalid"


async def test_category_save(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    res = await call(client, "category/save", name="Pets", icon="paw")
    assert res["success"] and res["result"]["snapshot"]["categories"][-1]["name"] == "Pets"
    cat_id = res["result"]["id"]
    res = await call(client, "category/save", category_id=cat_id, name="Animals", icon="other")
    assert res["result"]["snapshot"]["categories"][-1]["name"] == "Animals"
    assert (await call(client, "category/save", name="Bad", icon="nope"))["error"]["code"] == "invalid"
    assert (await call(client, "category/save", category_id="gone", name="A", icon="paw"))["error"]["code"] == "not_found"


async def test_archive(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, _ = await add_chore(client, setup)
    res = await call(client, "chore/archive", chore_id=cid)
    assert res["success"] and res["result"]["snapshot"]["chores"] == [] and res["result"]["snapshot"]["open"] == []
    assert (await call(client, "chore/archive", chore_id=cid))["error"]["code"] == "not_found"


async def test_settings_update_is_admin_only(hass, setup, hass_ws_client, hass_read_only_access_token):
    admin = await hass_ws_client(hass)
    res = await call(admin, "settings/update", summary_enabled=True, summary_time="19:30")
    assert res["success"]
    assert res["result"]["snapshot"]["settings"]["summary_enabled"] is True
    assert res["result"]["snapshot"]["settings"]["summary_time"] == "19:30"
    assert (await call(admin, "settings/update", summary_time="25:00"))["error"]["code"] == "invalid"

    reader = await hass_ws_client(hass, hass_read_only_access_token)
    denied = await call(reader, "settings/update", summary_enabled=False)
    assert not denied["success"] and denied["error"]["code"] == "unauthorized"
    assert (await call(admin, "list"))["result"]["settings"]["summary_enabled"] is True
    # everyone signed in may read and act
    assert (await call(reader, "list"))["success"]
    assert (await call(reader, "report", days=30))["success"]


async def test_person_move_by_websocket(hass, setup, hass_ws_client, hass_read_only_access_token):
    hass.states.async_set("person.kai_example", "home", {"friendly_name": "Kai Example"})
    admin = await hass_ws_client(hass)
    cid, snap = await add_chore(admin, setup, person="name:kai")
    occ = next(o for o in snap["open"] if o["chore_id"] == cid)["id"]
    await call(admin, "act", occurrence_id=occ, action="done", person="name:kai")

    reader = await hass_ws_client(hass, hass_read_only_access_token)
    denied = await call(reader, "person/move", from_person="name:kai", to_person="person.kai_example")
    assert not denied["success"] and denied["error"]["code"] == "unauthorized"

    for bad in ({"from_person": "person.kai_example", "to_person": "person.kai_example"},
                {"from_person": "name:kai", "to_person": "name:kai"}, {"from_person": 5, "to_person": "person.kai_example"}):
        res = await call(admin, "person/move", **bad)
        assert res["error"] == {"code": "invalid", "message": "Pick a person from the list."}, bad
    gone = await call(admin, "person/move", from_person="name:kai", to_person="person.gone")
    assert gone["error"] == {"code": "invalid", "message": "That person is no longer in Home Assistant."}

    res = await call(admin, "person/move", from_person="name:kai", to_person="person.kai_example")
    assert res["success"], res
    result = res["result"]
    assert (result["chores"], result["done"]) == (1, 1)
    assert result["snapshot"]["chores"][0]["person"] == "person.kai_example"
    assert result["snapshot"]["streaks"] == {"person.kai_example": 1}
    again = await call(admin, "person/move", from_person="name:kai", to_person="person.kai_example")
    assert (again["result"]["chores"], again["result"]["done"]) == (0, 0)


async def test_subscribe_pushes_after_a_change_debounced(hass, setup, hass_ws_client, freezer):
    sub = await hass_ws_client(hass)
    await sub.send_json_auto_id({"type": f"{DOMAIN}/subscribe"})
    assert (await sub.receive_json())["success"]
    first = await sub.receive_json()
    assert first["type"] == "event" and first["event"]["chores"] == [] and first["event"]["today"] == "2026-01-05"

    actor = await hass_ws_client(hass)
    cid, _ = await add_chore(actor, setup)
    await add_chore(actor, setup, name="Mop")
    freezer.tick(timedelta(milliseconds=300))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    pushed = await sub.receive_json()
    assert len(pushed["event"]["chores"]) == 2  # two changes, one push
    assert pushed["event"]["rev"] > first["event"]["rev"]
    await sub.send_json_auto_id({"type": "unsubscribe_events", "subscription": first["id"]})
    assert (await sub.receive_json())["success"]


async def test_update_event_fired_with_only_rev(hass, setup, hass_ws_client):
    events = []
    hass.bus.async_listen(EVENT_UPDATED, lambda e: events.append(dict(e.data)))
    client = await hass_ws_client(hass)
    await add_chore(client, setup)
    await hass.async_block_till_done()
    assert len(events) == 1 and set(events[0]) == {"rev"}


# ---- services ---------------------------------------------------------------------------------


async def test_services(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    out = await hass.services.async_call(
        DOMAIN, "add_chore", {"category_id": "cleaning", "where_kind": "house", "name": "Gutters", "reset_days": 30},
        blocking=True, return_response=True)
    cid = out["id"]
    runtime = hass.data[DOMAIN]
    assert [c["id"] for c in runtime.snapshot()["chores"]] == [cid]
    await hass.services.async_call(DOMAIN, "snooze", {"chore_id": cid, "days": 2, "by": "Robin"}, blocking=True)
    assert runtime.snapshot()["open"][0]["snoozed_until"] == "2026-02-06"  # due 02-04 + 2
    await hass.services.async_call(DOMAIN, "restart_schedule", {"chore_id": cid}, blocking=True)
    assert runtime.snapshot()["open"][0]["snoozed_until"] is None
    await hass.services.async_call(DOMAIN, "skip", {"chore_id": cid}, blocking=True)
    await hass.services.async_call(DOMAIN, "complete", {"chore_id": cid, "by": "Robin"}, blocking=True)
    items = (await call(client, "history", since="2026-01-01"))["result"]["items"]
    assert [(i["state"], i["by"]) for i in items] == [("done", "Robin"), ("skipped", None), ("restart", None)]
    from homeassistant.exceptions import ServiceValidationError
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "complete", {"chore_id": "missing"}, blocking=True)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "add_chore", {"category_id": "cleaning", "where_kind": "area", "where_id": "gone", "name": "X", "reset_days": 3},
            blocking=True)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "snooze", {"chore_id": cid, "days": 0}, blocking=True)


async def test_add_chore_service_takes_first_due(hass, setup):
    runtime = hass.data[DOMAIN]
    base = {"category_id": "cleaning", "where_kind": "house", "reset_days": 182}

    async def add(name, **extra):
        return (await hass.services.async_call(
            DOMAIN, "add_chore", {**base, "name": name, **extra}, blocking=True, return_response=True))["id"]

    def due_of(cid):
        return next(o for o in runtime.snapshot()["open"] if o["chore_id"] == cid)["due"]

    assert due_of(await add("Past", first_due="2025-10-02")) == "2025-10-02"
    assert due_of(await add("Today", first_due="2026-01-05")) == "2026-01-05"
    assert due_of(await add("Future", first_due="2026-03-01")) == "2026-03-01"
    assert due_of(await add("Absent")) == "2026-07-06"  # 2026-01-05 + 182
    assert due_of(await add("Null", first_due=None)) == "2026-07-06"
    # a YAML date written without quotes arrives as a date object; it reads the same
    from datetime import date
    assert due_of(await add("Yaml", first_due=date(2025, 10, 2))) == "2025-10-02"
    count = len(runtime.snapshot()["chores"])
    from homeassistant.exceptions import ServiceValidationError
    for bad in ("2036-01-04", "2016-01-07", "2026-02-30", "last Tuesday", "", 5):
        with pytest.raises(ServiceValidationError):
            await add("Nope", first_due=bad)
    with pytest.raises(vol.Invalid):  # a list never reaches the runtime: the service schema refuses it
        await add("Nope", first_due=["2026-01-05"])
    assert len(runtime.snapshot()["chores"]) == count


# ---- sensors, midnight, DST -------------------------------------------------------------------


async def test_sensors_count_visible_chores_and_roll_over_at_midnight(hass, setup, hass_ws_client, freezer):
    client = await hass_ws_client(hass)  # opened before the clock moves, so its login stays valid
    await add_chore(client, setup, name="Toilet", reset_days=1)          # due Tue 01-06
    await add_chore(client, setup, name="Oven", reset_days=3, show_before_days=2)  # due Thu, shows today as soon
    await hass.async_block_till_done()
    overdue = hass.states.get("sensor.house_chores_overdue")
    due_today = hass.states.get("sensor.house_chores_due_today")
    assert (overdue.state, due_today.state) == ("0", "0")
    assert overdue.attributes["state_class"] == "measurement" and overdue.attributes["icon"] == "mdi:broom"
    assert overdue.attributes["chores"] == []

    # midnight, Tue 2026-01-06 00:00:05 local = 06:00:05 UTC
    freezer.move_to("2026-01-06 06:00:06+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN].snapshot()["today"] == "2026-01-06"
    assert hass.states.get("sensor.house_chores_due_today").state == "1"
    assert hass.states.get("sensor.house_chores_due_today").attributes["chores"] == [
        {"id": hass.states.get("sensor.house_chores_due_today").attributes["chores"][0]["id"], "name": "Toilet", "due": "2026-01-06"}]

    freezer.move_to("2026-01-07 06:00:06+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass.states.get("sensor.house_chores_overdue").state == "1"
    assert hass.states.get("sensor.house_chores_overdue").attributes["chores"][0]["name"] == "Toilet"

    # a snoozed chore is not counted
    toilet = hass.states.get("sensor.house_chores_overdue").attributes["chores"][0]["id"]
    await hass.services.async_call(DOMAIN, "snooze", {"chore_id": toilet, "days": 2}, blocking=True)
    await hass.async_block_till_done()
    assert hass.states.get("sensor.house_chores_overdue").state == "0"


async def test_today_follows_the_configured_time_zone_across_a_dst_change(hass, setup, freezer):
    # Chicago springs forward on Sun 2026-03-08 at 02:00. Midnight there is still the new day's start.
    runtime = hass.data[DOMAIN]
    freezer.move_to("2026-03-08 05:59:00+00:00")   # Sat 23:59 CST, 03-07
    assert runtime.today().isoformat() == "2026-03-07"
    await hass.services.async_call(
        DOMAIN, "add_chore", {"category_id": "cleaning", "where_kind": "house", "name": "Spring", "reset_days": 1},
        blocking=True)
    assert runtime.snapshot()["today"] == "2026-03-07" and runtime.snapshot()["open"][0]["due"] == "2026-03-08"
    freezer.move_to("2026-03-08 06:00:06+00:00")   # 00:00:06 CST on 03-08, before the clock change
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN].snapshot()["today"] == "2026-03-08"
    # 24 hours later is already 01:00 CDT on 03-09 -- still just the next date, no skipped or doubled day
    freezer.move_to("2026-03-09 05:00:06+00:00")   # 00:00:06 CDT on 03-09
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN].snapshot()["today"] == "2026-03-09"
    # the fall-back day: Sun 2026-11-01 has 25 hours; local dates still advance one at a time
    freezer.move_to("2026-11-01 04:59:00+00:00")   # 23:59 CDT on 10-31
    assert hass.data[DOMAIN].today().isoformat() == "2026-10-31"
    freezer.move_to("2026-11-01 05:00:06+00:00")   # 00:00:06 CDT on 11-01
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN].snapshot()["today"] == "2026-11-01"
    freezer.move_to("2026-11-02 06:00:06+00:00")   # 00:00:06 CST on 11-02 (25 hours later)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN].snapshot()["today"] == "2026-11-02"


# ---- daily summary ----------------------------------------------------------------------------


async def make_overdue(hass, setup, client, freezer):
    await add_chore(client, setup, name="Toilet", reset_days=1)
    await add_chore(client, setup, name="Oven", reset_days=2)
    freezer.move_to("2026-01-08 13:00:00+00:00")   # Thu 07:00 local: both overdue
    async_fire_time_changed(hass)
    await hass.async_block_till_done()


async def test_summary_is_off_by_default(hass, setup, hass_ws_client, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_example")
    client = await hass_ws_client(hass)
    await make_overdue(hass, setup, client, freezer)
    freezer.move_to("2026-01-08 14:00:30+00:00")   # 08:00:30 local
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert calls == []


async def test_summary_sent_once_when_on(hass, setup, hass_ws_client, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_example")
    client = await hass_ws_client(hass)
    await make_overdue(hass, setup, client, freezer)
    hass.config_entries.async_update_entry(setup["entry"], options={"summary_targets": ["mobile_app_example"], "summary_time": "08:00:00"})
    await hass.async_block_till_done()
    assert hass.data[DOMAIN].snapshot()["settings"]["summary_targets"] == ["mobile_app_example"]
    assert hass.data[DOMAIN].snapshot()["settings"]["summary_enabled"] is False
    await hass.data[DOMAIN].update_settings({"summary_enabled": True})
    freezer.move_to("2026-01-08 14:00:00+00:00")   # 08:00:00 local
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(calls) == 1
    assert calls[0].data["title"] == "Chores"
    assert calls[0].data["message"] == "2 overdue: Toilet, Oven."
    freezer.move_to("2026-01-08 14:00:20+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(calls) == 1


async def test_summary_skipped_when_nothing_is_urgent_or_no_targets(hass, setup, hass_ws_client, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_example")
    client = await hass_ws_client(hass)
    await make_overdue(hass, setup, client, freezer)
    await call(client, "settings/update", summary_enabled=True)   # on, but no targets yet
    freezer.move_to("2026-01-08 14:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert calls == []


async def test_summary_survives_a_missing_notify_target(hass, setup, hass_ws_client, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_example")
    client = await hass_ws_client(hass)
    await make_overdue(hass, setup, client, freezer)
    hass.config_entries.async_update_entry(
        setup["entry"], options={"summary_targets": ["gone_target", "mobile_app_example"], "summary_time": "08:00"})
    await hass.async_block_till_done()
    await hass.data[DOMAIN].update_settings({"summary_enabled": True})
    freezer.move_to("2026-01-08 14:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(calls) == 1


async def test_summary_names_who_a_chore_is_for_and_skips_a_person_who_is_gone(hass, setup, hass_ws_client, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_example")
    hass.states.async_set("person.robin", "home", {"friendly_name": "Robin Example"})
    client = await hass_ws_client(hass)
    await add_chore(client, setup, name="Toilet", reset_days=1, person="person.robin")
    await add_chore(client, setup, name="Oven", reset_days=2, person="person.gone")
    freezer.move_to("2026-01-08 13:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.config_entries.async_update_entry(
        setup["entry"], options={"summary_targets": ["mobile_app_example"], "summary_time": "08:00"})
    await hass.async_block_till_done()
    await hass.data[DOMAIN].update_settings({"summary_enabled": True})
    freezer.move_to("2026-01-08 14:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert [c.data["message"] for c in calls] == ["2 overdue: Toilet (Robin), Oven."]
    # the sensors' attributes don't carry the person
    listed = hass.states.get("sensor.house_chores_overdue").attributes["chores"]
    assert [set(c) for c in listed] == [{"id", "name", "due"}] * 2


async def test_options_flow_lists_notify_services_and_writes_settings(hass, setup, hass_ws_client):
    async_mock_service(hass, "notify", "mobile_app_example")
    async_mock_service(hass, "notify", "send_message")
    entry = setup["entry"]
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] == "form" and result["step_id"] == "init"
    options = result["data_schema"].schema["summary_targets"].config["options"]
    assert "mobile_app_example" in options and "send_message" not in options
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {"summary_targets": ["mobile_app_example"], "summary_time": "19:45:00"})
    assert result["type"] == "create_entry"
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    settings = (await call(client, "list"))["result"]["settings"]
    assert settings["summary_targets"] == ["mobile_app_example"] and settings["summary_time"] == "19:45"


async def test_next_due_on_an_edit_moves_the_open_occurrence(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)  # today is Mon 2026-01-05
    cid, snap = await add_chore(client, setup, first_due="2026-01-06")
    await call(client, "act", occurrence_id=snap["open"][0]["id"], action="snooze", days=5)
    snap = (await call(client, "list"))["result"]
    assert snap["open"][0]["snoozed_until"] and snap["open"][0]["snooze_count"] == 1
    res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, name="Moved", next_due="2025-10-02"))
    assert res["success"], res
    occ = res["result"]["snapshot"]["open"][0]
    assert occ["due"] == "2025-10-02" and occ["snoozed_until"] is None and occ["snooze_count"] == 1  # overdue, snooze cleared
    # logged as a restart (never done or skipped), with the old due date
    items = (await call(client, "history", since="2026-01-01"))["result"]["items"]
    assert [(i["state"], i["due"]) for i in items] == [("restart", "2026-01-06")]
    # absent, null and the same day change nothing and log nothing more
    before = len((await call(client, "history", since="2026-01-01"))["result"]["items"])
    for extra in ({}, {"next_due": None}, {"next_due": "2025-10-02"}):
        res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, name="Moved", **extra))
        assert res["success"] and res["result"]["snapshot"]["open"][0]["due"] == "2025-10-02"
    assert len((await call(client, "history", since="2026-01-01"))["result"]["items"]) == before


async def test_next_due_is_checked_and_ignored_on_a_new_chore(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, snap = await add_chore(client, setup, next_due="2030-01-01")  # a new chore takes first_due, not next_due
    assert snap["open"][0]["due"] == "2026-01-12"
    for bad in ("2036-01-04", "2026-13-01", "soon", "", 20260105, True, ["2026-01-05"]):
        res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, next_due=bad))
        assert not res["success"] and res["error"]["code"] == "invalid", bad
    assert (await call(client, "list"))["result"]["open"][0]["due"] == "2026-01-12"  # nothing moved


# ---- people, streaks and photos ---------------------------------------------------------------


async def test_person_on_a_chore_by_websocket(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, snap = await add_chore(client, setup, person="person.robin")
    assert snap["chores"][0]["person"] == "person.robin" and snap["chores"][0]["photo"] is None
    assert snap["streaks"] == {}
    res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, name="Renamed"))
    assert res["result"]["snapshot"]["chores"][0]["person"] == "person.robin"  # an older dash sends none
    res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, person=None))
    assert res["result"]["snapshot"]["chores"][0]["person"] is None
    for bad in ("Robin", 5, ""):
        res = await call(client, "chore/save", chore_id=cid, **chore_payload(setup, person=bad))
        assert res["error"] == {"code": "invalid", "message": "Pick a person from the list."}, bad


async def test_done_with_and_without_a_person_by_websocket(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    _, snap = await add_chore(client, setup)
    occ = snap["open"][0]["id"]
    bad = await call(client, "act", occurrence_id=occ, action="done", person="Robin")
    assert bad["error"] == {"code": "invalid", "message": "Pick a person from the list."}
    res = await call(client, "act", occurrence_id=occ, action="done", person="name:robin")
    assert res["result"]["snapshot"]["streaks"] == {"name:robin": 1}
    undo = await call(client, "undo", action_id=res["result"]["action_id"])
    assert undo["result"]["snapshot"]["streaks"] == {}
    for extra in ({}, {"person": None}):
        occ = undo["result"]["snapshot"]["open"][0]["id"]
        res = await call(client, "act", occurrence_id=occ, action="done", **extra)
        assert res["success"] and res["result"]["snapshot"]["streaks"] == {}
        undo = await call(client, "undo", action_id=res["result"]["action_id"])
    # skip, snooze and restart ignore it, even a bad one
    occ = undo["result"]["snapshot"]["open"][0]["id"]
    for action in ("snooze", "restart", "skip"):
        res = await call(client, "act", occurrence_id=occ, action=action, person="Robin")
        assert res["success"] and res["result"]["snapshot"]["streaks"] == {}, action


async def test_services_take_a_person(hass, setup):
    runtime = hass.data[DOMAIN]
    base = {"category_id": "cleaning", "where_kind": "house", "reset_days": 30}
    out = await hass.services.async_call(
        DOMAIN, "add_chore", {**base, "name": "Gutters", "person": "person.robin"}, blocking=True, return_response=True)
    cid = out["id"]
    assert runtime.snapshot()["chores"][0]["person"] == "person.robin"
    await hass.services.async_call(DOMAIN, "complete", {"chore_id": cid, "person": "person.robin"}, blocking=True)
    assert runtime.snapshot()["streaks"] == {"person.robin": 1}
    await hass.services.async_call(DOMAIN, "complete", {"chore_id": cid}, blocking=True)  # credits nobody
    await hass.services.async_call(DOMAIN, "complete", {"chore_id": cid, "person": None}, blocking=True)
    assert runtime.snapshot()["streaks"] == {"person.robin": 1}
    from homeassistant.exceptions import ServiceValidationError
    with pytest.raises(ServiceValidationError, match="Pick a person from the list."):
        await hass.services.async_call(DOMAIN, "complete", {"chore_id": cid, "person": "Robin"}, blocking=True)
    with pytest.raises(ServiceValidationError, match="Pick a person from the list."):
        await hass.services.async_call(DOMAIN, "add_chore", {**base, "name": "X", "person": "Robin"}, blocking=True)
    with pytest.raises(vol.Invalid):  # only complete and add_chore take one
        await hass.services.async_call(DOMAIN, "skip", {"chore_id": cid, "person": "person.robin"}, blocking=True)
    assert len(runtime.snapshot()["chores"]) == 1


async def test_photo_of_the_largest_size_goes_through_both_ways(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, _ = await add_chore(client, setup)
    missing = await call(client, "photo", chore_id=cid)
    assert missing["error"]["code"] == "not_found"
    data = base64.b64encode(b"\xff\xd8\xff" + bytes(range(256)) * ((PHOTO_MAX - 3) // 256)
                            + bytes((PHOTO_MAX - 3) % 256)).decode("ascii")
    assert len(base64.b64decode(data)) == PHOTO_MAX
    saved = await call(client, "photo/save", chore_id=cid, data=data, by="Robin")
    assert saved["success"], saved
    ver = saved["result"]["photo"]
    assert ver and saved["result"]["snapshot"]["chores"][0]["photo"] == ver
    assert data[:100] not in str(saved["result"]["snapshot"])
    got = await call(client, "photo", chore_id=cid)
    assert got["result"] == {"photo": ver, "data": data}
    removed = await call(client, "photo/save", chore_id=cid, data=None)
    assert removed["result"]["photo"] is None and removed["result"]["snapshot"]["chores"][0]["photo"] is None
    assert (await call(client, "photo", chore_id=cid))["error"]["code"] == "not_found"


async def test_photo_save_refuses_bad_pictures_and_unknown_chores(hass, setup, hass_ws_client):
    client = await hass_ws_client(hass)
    cid, _ = await add_chore(client, setup)
    jpeg = base64.b64encode(b"\xff\xd8\xff\xe0made-up").decode("ascii")
    for bad in (base64.b64encode(b"\xff\xd8\xff" + bytes(PHOTO_MAX)).decode("ascii"), "not base64!",
                base64.b64encode(b"\x89PNG\r\n\x1a\n").decode("ascii"), base64.b64encode(b"<svg/>").decode("ascii"), 7):
        res = await call(client, "photo/save", chore_id=cid, data=bad)
        assert res["error"] == {"code": "invalid", "message": "That photo can't be used. Pick another."}
    assert not (await call(client, "photo/save", chore_id=cid))["success"]  # data is required: null removes
    assert (await call(client, "photo/save", chore_id="nope", data=jpeg))["error"]["code"] == "not_found"
    await call(client, "chore/archive", chore_id=cid)
    assert (await call(client, "photo/save", chore_id=cid, data=jpeg))["error"]["code"] == "not_found"
    assert (await call(client, "photo", chore_id=cid))["error"]["code"] == "not_found"


async def test_photo_commands_need_no_admin(hass, setup, hass_ws_client, hass_read_only_access_token):
    admin = await hass_ws_client(hass)
    cid, _ = await add_chore(admin, setup)
    jpeg = base64.b64encode(b"\xff\xd8\xff\xe0made-up").decode("ascii")
    reader = await hass_ws_client(hass, hass_read_only_access_token)
    assert (await call(reader, "photo/save", chore_id=cid, data=jpeg))["success"]
    assert (await call(reader, "photo", chore_id=cid))["result"]["data"] == jpeg
