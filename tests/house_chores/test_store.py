"""The SQLite store: migrations, one open occurrence per chore, each action's rows, undo, archive."""
from __future__ import annotations

import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from custom_components.house_chores import store as store_module
from custom_components.house_chores.store import SCHEMA_V1, ChoreStore, StoreError

TODAY = date(2026, 1, 5)  # a Monday
NOW = datetime(2026, 1, 5, 20, 0, tzinfo=timezone.utc)

FIELDS = {
    "category_id": "cleaning", "where_kind": "area", "where_id": "kitchen_example", "name": "Toilet",
    "description": "", "reset_days": 7, "show_before_days": 0, "snooze_days": 0, "fixed_schedule": False,
}


@pytest.fixture
def store(tmp_path):
    s = ChoreStore(str(tmp_path / "chores.db"))
    s.init(NOW)
    return s


def add(store, today=TODAY, now=NOW, **changes):
    return store.save_chore({**FIELDS, **changes}, None, today, now, "Robin", "user1")


def open_of(store, chore_id):
    snap = store.snapshot(TODAY)
    return next(o for o in snap["open"] if o["chore_id"] == chore_id)


def rows(store, sql, *args):
    con = sqlite3.connect(store.path)
    con.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in con.execute(sql, args)]
    finally:
        con.close()


def test_migration_from_empty_seeds_once(store):
    snap = store.snapshot(TODAY)
    assert [(c["name"], c["icon"]) for c in snap["categories"]] == [
        ("Cleaning", "broom"), ("Maintenance", "wrench"), ("Yard", "tree")]
    assert snap["chores"] == [] and snap["open"] == []
    assert snap["settings"] == {"summary_enabled": False, "summary_time": "08:00", "summary_targets": []}
    assert snap["today"] == "2026-01-05"
    assert rows(store, "SELECT version FROM schema_version") == [{"version": 1}, {"version": 2}]
    store.init(NOW)  # a second start changes nothing
    assert len(store.snapshot(TODAY)["categories"]) == 3
    assert rows(store, "SELECT COUNT(*) AS n FROM schema_version") == [{"n": 2}]


def test_database_uses_wal_and_foreign_keys(store):
    assert rows(store, "PRAGMA journal_mode") == [{"journal_mode": "wal"}]
    con = sqlite3.connect(store.path)
    con.execute("PRAGMA foreign_keys=ON")
    with pytest.raises(sqlite3.IntegrityError):
        con.execute("INSERT INTO occurrences (id, chore_id, due, state, created_at) VALUES ('x','nope','2026-01-01','open','t')")
    con.close()


def test_new_chore_gets_one_open_occurrence_at_today_plus_reset(store):
    cid = add(store)
    occ = open_of(store, cid)
    assert occ["due"] == "2026-01-12" and occ["state"] == "open" and occ["snooze_count"] == 0
    assert rows(store, "SELECT kind, by, user_id FROM events") == [{"kind": "create", "by": "Robin", "user_id": "user1"}]


def test_unique_index_allows_only_one_open_per_chore(store):
    cid = add(store)
    con = sqlite3.connect(store.path)
    with pytest.raises(sqlite3.IntegrityError):
        con.execute("INSERT INTO occurrences (id, chore_id, due, state, created_at) VALUES ('dup',?,'2026-02-01','open','t')", (cid,))
    con.close()


def test_unknown_category_is_invalid(store):
    with pytest.raises(StoreError) as err:
        add(store, category_id="nope")
    assert err.value.code == "invalid"


def test_done_closes_and_creates_next_from_today(store):
    cid = add(store)
    occ = open_of(store, cid)
    later = TODAY + timedelta(days=10)  # done 3 days late
    aid = store.act(occ["id"], "done", later, NOW, "Sam", "user2")
    closed = rows(store, "SELECT * FROM occurrences WHERE id = ?", occ["id"])[0]
    assert (closed["state"], closed["closed_on"], closed["closed_by"], closed["closed_user"]) == ("done", "2026-01-15", "Sam", "user2")
    assert closed["closed_at"] == "2026-01-05T20:00:00+00:00"
    nxt = open_of(store, cid)
    assert nxt["id"] != occ["id"] and nxt["due"] == "2026-01-22"  # today + 7
    assert rows(store, "SELECT kind FROM events WHERE id = ?", aid) == [{"kind": "done"}]
    assert rows(store, "SELECT COUNT(*) AS n FROM occurrences WHERE chore_id = ? AND state = 'open'", cid) == [{"n": 1}]


def test_done_with_fixed_schedule_counts_from_old_due(store):
    cid = add(store, fixed_schedule=True)  # due 2026-01-12
    store.act(open_of(store, cid)["id"], "done", date(2026, 1, 13), NOW, None, None)
    assert open_of(store, cid)["due"] == "2026-01-19"
    # far overdue: keeps adding reset until it is today or later
    store.act(open_of(store, cid)["id"], "done", date(2026, 2, 20), NOW, None, None)
    assert open_of(store, cid)["due"] == "2026-02-23"


def test_skip_is_not_done_and_next_is_today_plus_reset_even_when_fixed(store):
    cid = add(store, fixed_schedule=True)
    occ = open_of(store, cid)
    store.act(occ["id"], "skip", date(2026, 1, 20), NOW, "Sam", "user2")
    assert rows(store, "SELECT state, closed_on FROM occurrences WHERE id = ?", occ["id"]) == [{"state": "skipped", "closed_on": "2026-01-20"}]
    assert open_of(store, cid)["due"] == "2026-01-27"


def test_snooze_keeps_due_and_counts(store):
    cid = add(store)  # due 01-12
    occ = open_of(store, cid)
    store.act(occ["id"], "snooze", TODAY, NOW, None, None, 3)
    after = open_of(store, cid)
    assert (after["id"], after["due"], after["snoozed_until"], after["snooze_count"]) == (occ["id"], "2026-01-12", "2026-01-15", 1)
    # snoozing again once overdue counts from today
    store.act(occ["id"], "snooze", date(2026, 1, 20), NOW, None, None, 2)
    after = open_of(store, cid)
    assert (after["due"], after["snoozed_until"], after["snooze_count"]) == ("2026-01-12", "2026-01-22", 2)


def test_snooze_without_days_uses_chore_default_then_one(store):
    a = add(store, snooze_days=4)
    b = add(store, name="Oven", snooze_days=0)
    store.act(open_of(store, a)["id"], "snooze", TODAY, NOW, None, None)
    store.act(open_of(store, b)["id"], "snooze", TODAY, NOW, None, None)
    assert open_of(store, a)["snoozed_until"] == "2026-01-16"
    assert open_of(store, b)["snoozed_until"] == "2026-01-13"


def test_restart_moves_due_clears_snooze_and_is_not_done_or_skipped(store):
    cid = add(store)
    occ = open_of(store, cid)
    store.act(occ["id"], "snooze", TODAY, NOW, None, None, 5)
    store.act(occ["id"], "restart", date(2026, 1, 20), NOW, "Sam", "user2")
    after = open_of(store, cid)
    assert (after["id"], after["due"], after["snoozed_until"]) == (occ["id"], "2026-01-27", None)
    assert after["state"] == "open"
    assert rows(store, "SELECT COUNT(*) AS n FROM occurrences WHERE state != 'open'") == [{"n": 0}]
    hist = store.history("2026-01-01")
    assert [(h["state"], h["due"], h["closed_on"], h["by"]) for h in hist] == [("restart", "2026-01-12", "2026-01-20", "Sam")]


def test_acting_on_closed_or_missing_occurrence(store):
    cid = add(store)
    occ = open_of(store, cid)
    store.act(occ["id"], "done", TODAY, NOW, None, None)
    with pytest.raises(StoreError) as err:
        store.act(occ["id"], "done", TODAY, NOW, None, None)
    assert err.value.code == "not_open"
    with pytest.raises(StoreError) as err:
        store.act("nope", "done", TODAY, NOW, None, None)
    assert err.value.code == "not_found"


def test_undo_done_inside_120_seconds(store):
    cid = add(store)
    occ = open_of(store, cid)
    aid = store.act(occ["id"], "done", TODAY, NOW, "Sam", "user2")
    store.undo(aid, NOW + timedelta(seconds=120), None, "user2")
    back = open_of(store, cid)
    assert (back["id"], back["due"], back["state"]) == (occ["id"], "2026-01-12", "open")
    assert rows(store, "SELECT closed_at, closed_on, closed_by, closed_user FROM occurrences") == [
        {"closed_at": None, "closed_on": None, "closed_by": None, "closed_user": None}]
    assert rows(store, "SELECT COUNT(*) AS n FROM occurrences") == [{"n": 1}]
    assert rows(store, "SELECT kind FROM events ORDER BY id DESC LIMIT 1") == [{"kind": "undo"}]
    assert store.history("2026-01-01") == []


def test_undo_after_120_seconds_is_expired(store):
    cid = add(store)
    aid = store.act(open_of(store, cid)["id"], "done", TODAY, NOW, None, None)
    with pytest.raises(StoreError) as err:
        store.undo(aid, NOW + timedelta(seconds=121), None, None)
    assert err.value.code == "undo_expired"
    assert rows(store, "SELECT COUNT(*) AS n FROM occurrences WHERE state = 'done'") == [{"n": 1}]


def test_undo_after_a_later_action_on_the_same_chore_is_expired(store):
    cid = add(store)
    first = store.act(open_of(store, cid)["id"], "done", TODAY, NOW, None, None)
    store.act(open_of(store, cid)["id"], "snooze", TODAY, NOW, None, None, 2)
    with pytest.raises(StoreError) as err:
        store.undo(first, NOW + timedelta(seconds=5), None, None)
    assert err.value.code == "undo_expired"


def test_undo_is_not_blocked_by_other_chores_and_not_repeatable(store):
    a, b = add(store), add(store, name="Oven")
    aid = store.act(open_of(store, a)["id"], "done", TODAY, NOW, None, None)
    store.act(open_of(store, b)["id"], "done", TODAY, NOW, None, None)
    store.undo(aid, NOW + timedelta(seconds=5), None, None)
    with pytest.raises(StoreError) as err:  # the undo is now the newest event for chore a
        store.undo(aid, NOW + timedelta(seconds=6), None, None)
    assert err.value.code == "undo_expired"


def test_undo_snooze_and_restart_restore_exactly(store):
    cid = add(store)
    occ = open_of(store, cid)
    snooze = store.act(occ["id"], "snooze", TODAY, NOW, None, None, 4)
    store.undo(snooze, NOW, None, None)
    assert (open_of(store, cid)["snoozed_until"], open_of(store, cid)["snooze_count"]) == (None, 0)
    restart = store.act(occ["id"], "restart", date(2026, 1, 9), NOW, None, None)
    store.undo(restart, NOW, None, None)
    assert open_of(store, cid)["due"] == "2026-01-12"
    assert store.history("2026-01-01") == []  # an undone restart leaves the history


def test_undo_unknown_or_not_undoable(store):
    cid = add(store)
    for aid in (9999, 1):  # 1 is the create event
        with pytest.raises(StoreError) as err:
            store.undo(aid, NOW, None, None)
        assert err.value.code == "undo_expired"
    assert cid


def test_edit_keeps_open_due_date(store):
    cid = add(store)
    before = open_of(store, cid)
    store.save_chore({**FIELDS, "reset_days": 30, "name": "Toilet bowl"}, cid, TODAY, NOW, None, None)
    chore = next(c for c in store.snapshot(TODAY)["chores"] if c["id"] == cid)
    assert (chore["name"], chore["reset_days"]) == ("Toilet bowl", 30)
    assert open_of(store, cid) == before
    with pytest.raises(StoreError) as err:
        store.save_chore(FIELDS, "nope", TODAY, NOW, None, None)
    assert err.value.code == "not_found"


def test_archive_closes_as_replaced_and_hides_the_chore(store):
    cid = add(store)
    occ = open_of(store, cid)
    store.archive_chore(cid, date(2026, 1, 8), NOW, "Sam", "user2")
    snap = store.snapshot(TODAY)
    assert snap["chores"] == [] and snap["open"] == []
    assert rows(store, "SELECT state, closed_on, closed_by FROM occurrences WHERE id = ?", occ["id"]) == [
        {"state": "replaced", "closed_on": "2026-01-08", "closed_by": "Sam"}]
    assert rows(store, "SELECT active FROM chores") == [{"active": 0}]
    assert [h["state"] for h in store.history("2026-01-01")] == ["replaced"]
    with pytest.raises(StoreError) as err:
        store.archive_chore(cid, TODAY, NOW, None, None)
    assert err.value.code == "not_found"


def test_deleted_area_keeps_the_chore_in_the_snapshot(store):
    # the store never looks at the area registry: a chore whose room is gone stays listed
    cid = add(store, where_id="room_that_was_removed")
    chore = next(c for c in store.snapshot(TODAY)["chores"] if c["id"] == cid)
    assert (chore["where_kind"], chore["where_id"]) == ("area", "room_that_was_removed")
    store.act(open_of(store, cid)["id"], "done", TODAY, NOW, None, None)
    assert any(c["id"] == cid for c in store.snapshot(TODAY)["chores"])


def test_categories_add_edit_and_limit(store):
    cid = store.save_category({"name": "Pets", "icon": "paw", "sort": None}, None, NOW, None, None)
    snap = store.snapshot(TODAY)
    assert snap["categories"][-1] == {"id": cid, "name": "Pets", "icon": "paw", "sort": 3}
    store.save_category({"name": "Animals", "icon": "paw", "sort": None}, cid, NOW, None, None)
    assert next(c for c in store.snapshot(TODAY)["categories"] if c["id"] == cid)["name"] == "Animals"
    with pytest.raises(StoreError) as err:
        store.save_category({"name": "x", "icon": "paw", "sort": None}, "nope", NOW, None, None)
    assert err.value.code == "not_found"
    for i in range(16):
        store.save_category({"name": f"C{i}", "icon": "other", "sort": None}, None, NOW, None, None)
    assert len(store.snapshot(TODAY)["categories"]) == 20
    with pytest.raises(StoreError) as err:
        store.save_category({"name": "21st", "icon": "other", "sort": None}, None, NOW, None, None)
    assert err.value.code == "invalid"


def test_settings_roundtrip(store):
    store.update_settings({"summary_enabled": True, "summary_time": "19:30", "summary_targets": ["mobile_app_example"]})
    assert store.snapshot(TODAY)["settings"] == {
        "summary_enabled": True, "summary_time": "19:30", "summary_targets": ["mobile_app_example"]}
    store.update_settings({"summary_enabled": False, "unknown_key": 1})
    assert store.snapshot(TODAY)["settings"]["summary_enabled"] is False


def test_history_filters_order_and_limit(store):
    a, b = add(store), add(store, name="Oven")
    for day, cid in ((6, a), (7, b), (8, a)):
        store.act(open_of(store, cid)["id"], "done", date(2026, 1, day), NOW + timedelta(minutes=day), "Sam", None)
    allh = store.history("2026-01-01")
    assert [h["closed_on"] for h in allh] == ["2026-01-08", "2026-01-07", "2026-01-06"]
    assert allh[0]["chore_name"] == "Toilet" and allh[0]["by"] == "Sam"
    assert [h["closed_on"] for h in store.history("2026-01-07", "2026-01-07")] == ["2026-01-07"]
    assert len(store.history("2026-01-01", chore_id=a)) == 2
    assert len(store.history("2026-01-01", limit=1)) == 1
    with pytest.raises(ValueError):
        store.history("nope")


def test_sql_is_parameterised(store):
    cid = add(store, name="Robert'); DROP TABLE chores;--")
    assert next(c for c in store.snapshot(TODAY)["chores"] if c["id"] == cid)["name"].startswith("Robert'")
    assert rows(store, "SELECT COUNT(*) AS n FROM chores") == [{"n": 1}]


def test_new_chore_with_first_due_opens_there_and_edit_keeps_it(store):
    first = date(2025, 12, 1)
    cid = store.save_chore(FIELDS, None, TODAY, NOW, None, None, first)
    assert open_of(store, cid)["due"] == first.isoformat()
    # an edit never moves the open date, and a first_due passed with it is ignored
    store.save_chore({**FIELDS, "name": "Renamed"}, cid, TODAY, NOW, None, None, date(2030, 1, 1))
    assert open_of(store, cid)["due"] == first.isoformat()


# ---- version 2: the upgrade ------------------------------------------------------------------


def v1_file(path):
    """A version 1 database as v0.35.0 leaves it: a chore with a Done behind it and a snooze open."""
    con = sqlite3.connect(path)
    con.executescript(SCHEMA_V1)
    con.executescript("""
        INSERT INTO schema_version (version) VALUES (1);
        INSERT INTO categories (id, name, icon, sort) VALUES ('pets', 'Pets', 'paw', 0);
        INSERT INTO chores (id, category_id, where_kind, where_id, name, reset_days, created_at, updated_at)
          VALUES ('c1', 'pets', 'house', NULL, 'Brush the cat', 7, 't', 't');
        INSERT INTO occurrences (id, chore_id, due, state, created_at, closed_at, closed_on, closed_by)
          VALUES ('o1', 'c1', '2026-01-04', 'done', 't', '2026-01-04T10:00:00+00:00', '2026-01-04', 'Robin');
        INSERT INTO occurrences (id, chore_id, due, state, snoozed_until, snooze_count, created_at)
          VALUES ('o2', 'c1', '2026-01-11', 'open', '2026-01-13', 2, 't');
        INSERT INTO events (at, kind, chore_id, occurrence_id, by) VALUES ('2026-01-04T10:00:00+00:00', 'done', 'c1', 'o1', 'Robin');
        INSERT INTO settings (key, value) VALUES ('summary_time', '19:00');
    """)
    con.commit()
    con.close()


def test_a_version_1_file_upgrades_with_nothing_lost(tmp_path):
    path = str(tmp_path / "chores.db")
    v1_file(path)
    store = ChoreStore(path)
    store.init(NOW)
    snap = store.snapshot(TODAY)
    assert [c["name"] for c in snap["categories"]] == ["Pets"]  # not seeded again
    assert [(c["id"], c["name"], c["person"], c["photo"]) for c in snap["chores"]] == [
        ("c1", "Brush the cat", None, None)]
    assert snap["open"] == [{"id": "o2", "chore_id": "c1", "due": "2026-01-11", "state": "open",
                             "snoozed_until": "2026-01-13", "snooze_count": 2}]
    assert [(h["state"], h["by"]) for h in store.history("2026-01-01")] == [("done", "Robin")]
    assert snap["streaks"] == {}  # an old Done has a name only, so it counts for nobody
    assert snap["settings"]["summary_time"] == "19:00"
    store.init(NOW)  # a second start changes nothing
    assert rows(store, "SELECT version FROM schema_version") == [{"version": 1}, {"version": 2}]


def test_a_failure_half_way_leaves_version_1_whole(tmp_path, monkeypatch):
    path = str(tmp_path / "chores.db")
    v1_file(path)
    store = ChoreStore(path)
    schema = "SELECT type, name, sql FROM sqlite_master ORDER BY type, name"
    before = rows(store, schema)
    monkeypatch.setattr(store_module, "SCHEMA_V2", store_module.SCHEMA_V2 + "CREATE TABLE nonsense (;\n")
    with pytest.raises(StoreError) as err:
        store.init(NOW)
    assert err.value.code == "storage"
    assert rows(store, schema) == before
    assert rows(store, "SELECT version FROM schema_version") == [{"version": 1}]
    assert copy_rows(tmp_path, "SELECT version FROM schema_version") == [(1,)]  # the copy is there after the failure
    monkeypatch.undo()
    store.init(NOW)  # and the next start finishes the job
    assert rows(store, "SELECT version FROM schema_version") == [{"version": 1}, {"version": 2}]


# ---- the copy before an upgrade --------------------------------------------------------------


def copy_of(tmp_path):
    return tmp_path / "chores.before-upgrade.db"


def copy_rows(tmp_path, sql):
    con = sqlite3.connect(copy_of(tmp_path))
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


def test_an_upgrade_leaves_a_version_1_copy_with_every_row(tmp_path):
    path = str(tmp_path / "chores.db")
    v1_file(path)
    open_db = sqlite3.connect(path)  # stays open, so the new row stays in the WAL file
    try:
        open_db.execute("PRAGMA journal_mode=WAL")
        open_db.execute("PRAGMA wal_autocheckpoint=0")
        open_db.execute("INSERT INTO settings (key, value) VALUES ('in_wal', 'yes')")
        open_db.commit()
        assert Path(path + "-wal").stat().st_size > 0
        ChoreStore(path).init(NOW)
    finally:
        open_db.close()
    assert copy_rows(tmp_path, "PRAGMA integrity_check") == [("ok",)]
    assert copy_rows(tmp_path, "SELECT version FROM schema_version") == [(1,)]
    assert copy_rows(tmp_path, "SELECT id FROM chores") == [("c1",)]
    assert copy_rows(tmp_path, "SELECT id FROM occurrences ORDER BY id") == [("o1",), ("o2",)]
    assert copy_rows(tmp_path, "SELECT occurrence_id FROM events") == [("o1",)]
    assert copy_rows(tmp_path, "SELECT key FROM settings ORDER BY key") == [("in_wal",), ("summary_time",)]
    assert sorted(p.name for p in tmp_path.glob("chores.before-upgrade.db*")) == ["chores.before-upgrade.db"]


def test_a_second_start_leaves_the_copy_alone(tmp_path):
    path = str(tmp_path / "chores.db")
    v1_file(path)
    store = ChoreStore(path)
    store.init(NOW)
    before = (copy_of(tmp_path).read_bytes(), copy_of(tmp_path).stat().st_mtime_ns)
    add(store, category_id="pets", where_kind="house", where_id=None)
    store.init(NOW)
    assert (copy_of(tmp_path).read_bytes(), copy_of(tmp_path).stat().st_mtime_ns) == before


def test_a_new_house_gets_no_copy(store, tmp_path):
    store.init(NOW)
    assert not list(tmp_path.glob("*.before-upgrade.db*"))


def test_an_older_copy_and_a_leftover_part_are_replaced(tmp_path):
    path = str(tmp_path / "chores.db")
    v1_file(path)
    copy_of(tmp_path).write_bytes(b"the copy from the upgrade before")
    Path(str(copy_of(tmp_path)) + ".part").write_bytes(b"half a copy")
    ChoreStore(path).init(NOW)
    assert copy_rows(tmp_path, "SELECT id FROM chores") == [("c1",)]
    assert not Path(str(copy_of(tmp_path)) + ".part").exists()


@pytest.mark.parametrize("failure", [OSError("No space left on device"), sqlite3.OperationalError("database or disk is full")])
def test_no_copy_no_upgrade(tmp_path, monkeypatch, failure):
    path = str(tmp_path / "chores.db")
    v1_file(path)
    copy_of(tmp_path).write_bytes(b"a good older copy")
    store = ChoreStore(path)
    schema = "SELECT type, name, sql FROM sqlite_master ORDER BY type, name"
    before = rows(store, schema)

    def fail(*args, **kwargs):
        raise failure

    monkeypatch.setattr(store_module.os, "replace", fail)
    with pytest.raises(StoreError) as err:
        store.init(NOW)
    assert (err.value.code, err.value.message) == ("storage", "Chores could not be copied before the upgrade.")
    assert rows(store, schema) == before
    assert rows(store, "SELECT version FROM schema_version") == [{"version": 1}]
    assert copy_of(tmp_path).read_bytes() == b"a good older copy"  # a half-made copy never replaces a good one
    monkeypatch.undo()
    store.init(NOW)
    assert rows(store, "SELECT version FROM schema_version") == [{"version": 1}, {"version": 2}]
    assert copy_rows(tmp_path, "SELECT id FROM chores") == [("c1",)]


# ---- assigned person -------------------------------------------------------------------------


def person_of(store, chore_id):
    return next(c for c in store.snapshot(TODAY)["chores"] if c["id"] == chore_id)["person"]


def test_person_is_saved_kept_and_cleared(store):
    cid = add(store, person="person.robin")
    assert person_of(store, cid) == "person.robin"
    store.save_chore({**FIELDS, "name": "Renamed"}, cid, TODAY, NOW, None, None)  # an older dash: no key
    assert person_of(store, cid) == "person.robin"
    store.save_chore({**FIELDS, "person": "name:sam"}, cid, TODAY, NOW, None, None)
    assert person_of(store, cid) == "name:sam"
    store.save_chore({**FIELDS, "person": None}, cid, TODAY, NOW, None, None)
    assert person_of(store, cid) is None
    assert person_of(store, add(store, name="Oven")) is None


def test_done_credits_a_person_and_undo_takes_it_back(store):
    cid = add(store)
    aid = store.act(open_of(store, cid)["id"], "done", TODAY, NOW, "Robin", None, person="person.robin")
    assert rows(store, "SELECT done_person FROM occurrences WHERE state = 'done'") == [{"done_person": "person.robin"}]
    store.undo(aid, NOW, None, None)
    assert rows(store, "SELECT done_person FROM occurrences") == [{"done_person": None}]
    assert store.snapshot(TODAY)["streaks"] == {}
    store.act(open_of(store, cid)["id"], "done", TODAY, NOW, None, None)  # nobody credited
    assert rows(store, "SELECT COUNT(*) AS n FROM occurrences WHERE done_person IS NOT NULL") == [{"n": 0}]


def test_skip_ignores_a_person(store):
    cid = add(store)
    store.act(open_of(store, cid)["id"], "skip", TODAY, NOW, None, None, person="person.robin")
    assert rows(store, "SELECT COUNT(*) AS n FROM occurrences WHERE done_person IS NOT NULL") == [{"n": 0}]


# ---- streaks ---------------------------------------------------------------------------------


def done(store, chore_id, on, person="person.robin"):
    return store.act(open_of(store, chore_id)["id"], "done", on, NOW, None, None, person=person)


def test_streaks_count_credited_dones_only_and_skip_and_snooze_change_nothing(store):
    a = add(store)  # due 01-12
    done(store, a, TODAY)
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 1}
    store.act(open_of(store, a)["id"], "snooze", TODAY, NOW, None, None, 2)
    store.act(open_of(store, a)["id"], "skip", date(2026, 3, 1), NOW, None, None)  # long overdue, skipped
    done(store, add(store, name="Oven"), date(2026, 3, 1), person=None)  # late, but nobody's
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 1}


def test_a_late_done_ends_the_streak_and_undo_restores_it(store):
    a, b = add(store), add(store, name="Oven")  # both due 01-12
    done(store, a, TODAY)
    late = done(store, b, date(2026, 1, 13))
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 0}
    store.undo(late, NOW, None, None)
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 1}


def test_archived_chores_still_count(store):
    cid = add(store)
    done(store, cid, TODAY)
    store.archive_chore(cid, TODAY, NOW, None, None)
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 1}


@pytest.mark.parametrize("late_one_created_first", [True, False])
def test_two_ticks_in_one_second_are_ordered_by_the_event(store, late_one_created_first):
    # The late one is ticked first and the on-time one last, with the same closed_at: the streak is 1.
    if late_one_created_first:
        late = add(store, reset_days=1)  # due 01-06
        ok = add(store, name="Oven", reset_days=30)
    else:
        ok = add(store, name="Oven", reset_days=30)
        late = add(store, reset_days=1)
    on = date(2026, 1, 8)
    done(store, late, on)
    done(store, ok, on)
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 1}


def test_a_done_again_after_undo_takes_its_new_place_in_the_order(store):
    ok, late = add(store, name="Oven", reset_days=30), add(store, reset_days=1)
    on = date(2026, 1, 8)
    first = done(store, ok, on)
    store.undo(first, NOW, None, None)
    done(store, late, on)
    done(store, ok, on)
    assert store.snapshot(TODAY)["streaks"] == {"person.robin": 1}


# ---- moving a person --------------------------------------------------------------------------


def people_of(store):
    return (sorted(str(r["person"]) for r in rows(store, "SELECT person FROM chores")),
            sorted(str(r["done_person"]) for r in rows(store, "SELECT done_person FROM occurrences")
                   if r["done_person"] is not None))


def test_a_move_takes_chores_and_dones_archived_ones_too(store):
    a, b = add(store, person="name:kai"), add(store, name="Oven", person="name:kai")
    add(store, name="Gutters", person="person.robin")
    done(store, a, TODAY, person="name:kai")
    done(store, b, TODAY, person="name:kai")
    store.archive_chore(b, TODAY, NOW, None, None)
    assert store.move_person("name:kai", "person.kai_example", NOW, "Robin", "user1") == (2, 2)
    assert people_of(store) == (["person.kai_example", "person.kai_example", "person.robin"],
                                ["person.kai_example", "person.kai_example"])
    assert rows(store, "SELECT chore_id, occurrence_id FROM events WHERE kind = 'person'") == [
        {"chore_id": None, "occurrence_id": None}]


def test_a_move_takes_the_streak_and_merges_two_in_order(store):
    for name in ("Toilet", "Oven"):
        done(store, add(store, name=name), TODAY, person="name:kai")
    done(store, add(store, name="Gutters"), date(2026, 1, 13), person="person.kai_example")  # late
    done(store, add(store, name="Sink"), TODAY, person="name:kai")
    assert store.snapshot(TODAY)["streaks"] == {"name:kai": 3, "person.kai_example": 0}
    store.move_person("name:kai", "person.kai_example", NOW, None, None)
    assert store.snapshot(TODAY)["streaks"] == {"person.kai_example": 1}  # the one after the late one


def test_a_second_move_changes_and_logs_nothing(store):
    add(store, person="name:kai")
    assert store.move_person("name:kai", "person.kai_example", NOW, None, None) == (1, 0)
    before = rows(store, "SELECT COUNT(*) AS n FROM events")
    assert store.move_person("name:kai", "person.kai_example", NOW, None, None) == (0, 0)
    assert rows(store, "SELECT COUNT(*) AS n FROM events") == before


def test_undo_of_a_done_works_after_a_move(store):
    cid = add(store, person="name:kai")
    action = done(store, cid, TODAY, person="name:kai")
    store.move_person("name:kai", "person.kai_example", NOW, None, None)
    store.undo(action, NOW, None, None)
    assert open_of(store, cid)["due"] == "2026-01-12"
    assert people_of(store) == (["person.kai_example"], [])
    assert store.history("2026-01-01") == []


# ---- photos ----------------------------------------------------------------------------------

JPEG = b"\xff\xd8\xff\xe0" + b"made-up picture"


def photo_of(store, chore_id):
    return next(c for c in store.snapshot(TODAY)["chores"] if c["id"] == chore_id)["photo"]


def test_photo_save_read_replace_and_remove(store):
    cid = add(store)
    assert photo_of(store, cid) is None
    first = store.save_photo(cid, JPEG, NOW, "Robin", "user1")
    assert photo_of(store, cid) == first and store.photo(cid) == (first, JPEG)
    second = store.save_photo(cid, JPEG + b"2", NOW, None, None)
    assert second != first and store.photo(cid) == (second, JPEG + b"2")
    assert store.save_photo(cid, None, NOW, None, None) is None
    assert photo_of(store, cid) is None
    with pytest.raises(StoreError) as err:
        store.photo(cid)
    assert err.value.code == "not_found"
    before = rows(store, "SELECT COUNT(*) AS n FROM events")
    store.save_photo(cid, None, NOW, None, None)  # nothing to remove: nothing logged
    assert rows(store, "SELECT COUNT(*) AS n FROM events") == before


def test_the_snapshot_and_the_events_never_hold_the_picture(store):
    cid = add(store)
    store.save_photo(cid, JPEG, NOW, None, None)
    assert "made-up picture" not in str(store.snapshot(TODAY))
    assert "made-up picture" not in str(rows(store, "SELECT * FROM events"))


def test_archive_deletes_the_photo_and_unknown_chores_are_not_found(store):
    cid = add(store)
    store.save_photo(cid, JPEG, NOW, None, None)
    store.archive_chore(cid, TODAY, NOW, None, None)
    assert rows(store, "SELECT COUNT(*) AS n FROM photos") == [{"n": 0}]
    for chore_id in (cid, "nope"):
        for call in (lambda: store.photo(chore_id), lambda: store.save_photo(chore_id, JPEG, NOW, None, None),
                     lambda: store.save_photo(chore_id, None, NOW, None, None)):
            with pytest.raises(StoreError) as err:
                call()
            assert err.value.code == "not_found"

MARKER = b"made-up-photo-marker;"


def marked(n=5000):
    return b"\xff\xd8\xff" + MARKER * n


def bytes_on_disk(store):
    """Everything SQLite keeps for the store: the file and, when it is there, its write-ahead log."""
    base = Path(store.path)
    return b"".join(p.read_bytes() for p in (base, base.with_name(base.name + "-wal")) if p.exists())


@pytest.mark.parametrize("how", ["remove", "replace", "archive"])
def test_a_photo_that_leaves_leaves_no_bytes_in_the_file(store, how):
    cid = add(store)
    store.save_photo(cid, marked(), NOW, None, None)
    assert MARKER in bytes_on_disk(store)
    if how == "archive":
        store.archive_chore(cid, TODAY, NOW, None, None)
    else:
        store.save_photo(cid, None if how == "remove" else b"\xff\xd8\xff small", NOW, None, None)
    assert MARKER not in bytes_on_disk(store)


def test_start_up_deletes_the_photo_of_an_archived_chore(store):
    """v0.35.0, after an install is taken back, archives a chore without knowing the photos table."""
    gone, kept = add(store), add(store, name="Sink")
    store.save_photo(gone, marked(), NOW, None, None)
    store.save_photo(kept, JPEG, NOW, None, None)
    con = sqlite3.connect(store.path)
    with con:
        con.execute("UPDATE chores SET active = 0 WHERE id = ?", (gone,))
    con.close()
    store.init(NOW)
    assert rows(store, "SELECT chore_id FROM photos") == [{"chore_id": kept}]
    assert MARKER not in bytes_on_disk(store)
