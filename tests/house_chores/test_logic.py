"""Date rules and input checks (plan sections 2, 5.1 and 5.7). Pure: no Home Assistant needed."""
from __future__ import annotations

import base64
from datetime import date, timedelta

import pytest

from custom_components.house_chores import logic as lg
from custom_components.house_chores.const import PHOTO_MAX

D = date  # short alias
MON = D(2026, 1, 5)  # a Monday


def test_next_due_normal_counts_from_today():
    assert lg.next_due(D(2026, 1, 10), D(2026, 1, 5), 7, False) == D(2026, 1, 17)


def test_next_due_fixed_counts_from_old_due():
    assert lg.next_due(D(2026, 1, 5), D(2026, 1, 5), 7, True) == D(2026, 1, 12)
    # done early: still the old schedule
    assert lg.next_due(D(2026, 1, 3), D(2026, 1, 5), 7, True) == D(2026, 1, 12)


def test_next_due_fixed_far_overdue_keeps_adding():
    # 30 days late on a 7-day chore: lands on the schedule, today or later
    old = D(2026, 1, 5)
    today = old + timedelta(days=30)
    got = lg.next_due(today, old, 7, True)
    assert got >= today and (got - old).days % 7 == 0
    assert got == old + timedelta(days=35)
    # exactly on a boundary day: that day counts ("today or later")
    assert lg.next_due(old + timedelta(days=14), old, 7, True) == old + timedelta(days=14)


def test_snooze_until_not_yet_due_counts_from_due():
    assert lg.snooze_until(D(2026, 1, 5), D(2026, 1, 10), 3) == D(2026, 1, 13)


def test_snooze_until_overdue_counts_from_today():
    assert lg.snooze_until(D(2026, 1, 10), D(2026, 1, 5), 3) == D(2026, 1, 13)


def test_snooze_until_due_today():
    assert lg.snooze_until(D(2026, 1, 5), D(2026, 1, 5), 1) == D(2026, 1, 6)


def test_show_from():
    assert lg.show_from(D(2026, 1, 11), 7, None) == D(2026, 1, 4)
    assert lg.show_from(D(2026, 1, 11), 7, D(2026, 1, 20)) == D(2026, 1, 20)
    assert lg.show_from(D(2026, 1, 11), 0, None) == D(2026, 1, 11)


def test_buckets_on_boundary_days():
    due = D(2026, 1, 11)
    b = lambda today, before=7, snz=None: lg.bucket(today, due, before, snz)  # noqa: E731
    assert b(D(2026, 1, 3)) == "later"          # day before it shows
    assert b(D(2026, 1, 4)) == "soon"           # shows today
    assert b(D(2026, 1, 10)) == "soon"
    assert b(D(2026, 1, 11)) == "today"
    assert b(D(2026, 1, 12)) == "overdue"
    # snoozed: hidden until snoozed_until, even when overdue
    assert b(D(2026, 1, 12), 7, D(2026, 1, 14)) == "snoozed"
    assert b(D(2026, 1, 13), 7, D(2026, 1, 14)) == "snoozed"
    assert b(D(2026, 1, 14), 7, D(2026, 1, 14)) == "overdue"   # visible again, and still late
    # snooze on a not-yet-due chore: visible again on the snooze date as 'soon'
    assert b(D(2026, 1, 6), 7, D(2026, 1, 6)) == "soon"


def test_show_before_zero_and_max():
    due = D(2026, 3, 10)
    assert lg.bucket(D(2026, 3, 9), due, 0, None) == "later"
    assert lg.bucket(D(2026, 3, 10), due, 0, None) == "today"
    # reset 7, show_before 6 (reset - 1): shows the day after the last one was done
    assert lg.bucket(D(2026, 3, 4), due, 6, None) == "soon"
    assert lg.bucket(D(2026, 3, 3), due, 6, None) == "later"


def test_example_toilet_added_monday_shows_next_monday():
    # 7 days, show 0 days early, added Monday: due next Monday, hidden until then
    due = MON + timedelta(days=7)
    assert lg.bucket(MON, due, 0, None) == "later"
    assert lg.bucket(MON + timedelta(days=6), due, 0, None) == "later"
    assert lg.bucket(due, due, 0, None) == "today"


def test_example_furnace_filter_shows_on_day_83_due_day_90():
    start = D(2026, 1, 1)
    due = start + timedelta(days=90)
    assert lg.bucket(start + timedelta(days=82), due, 7, None) == "later"
    assert lg.bucket(start + timedelta(days=83), due, 7, None) == "soon"
    assert lg.bucket(start + timedelta(days=90), due, 7, None) == "today"


def test_parse_date():
    assert lg.parse_date("2026-02-28") == D(2026, 2, 28)
    for bad in ("2026-2-3", "nope", "", 5, "2026-13-01"):
        with pytest.raises(ValueError):
            lg.parse_date(bad)  # type: ignore[arg-type]


GOOD = {
    "category_id": "cat1", "where_kind": "area", "where_id": "kitchen_example",
    "name": " Wipe bench ", "description": "", "reset_days": 7, "show_before_days": 2,
    "snooze_days": 1, "fixed_schedule": False,
}
AREAS = {"kitchen_example", "hall_example"}
FLOORS = {"main_example"}


def bad(**changes):
    data = {**GOOD, **changes}
    with pytest.raises(ValueError) as err:
        lg.validate_input(data, AREAS, FLOORS)
    return err.value.args[0]


def test_validate_good_trims_and_ignores_unknown_keys():
    out = lg.validate_input({**GOOD, "extra": 1}, AREAS, FLOORS)
    assert out["name"] == "Wipe bench"
    assert "extra" not in out


def test_validate_defaults_for_optional_fields():
    out = lg.validate_input(
        {"category_id": "c", "where_kind": "house", "where_id": None, "name": "Gutters", "reset_days": 30},
        AREAS, FLOORS)
    assert (out["description"], out["show_before_days"], out["snooze_days"], out["fixed_schedule"]) == ("", 0, 0, False)


def test_validate_name_limits():
    assert bad(name="   ") == "name"
    assert bad(name="x" * 101) == "name"
    assert bad(name=5) == "name"
    lg.validate_input({**GOOD, "name": "x" * 100}, AREAS, FLOORS)


def test_validate_description_limit():
    assert bad(description="d" * 501) == "description"
    lg.validate_input({**GOOD, "description": "d" * 500}, AREAS, FLOORS)


def test_validate_reset_and_show_before():
    assert bad(reset_days=0) == "reset_days"
    assert bad(reset_days=3651) == "reset_days"
    assert bad(reset_days="7") == "reset_days"
    assert bad(reset_days=True) == "reset_days"
    lg.validate_input({**GOOD, "reset_days": 3650, "show_before_days": 3649}, AREAS, FLOORS)
    assert bad(reset_days=7, show_before_days=7) == "show_before_days"
    assert bad(show_before_days=-1) == "show_before_days"
    assert bad(reset_days=1, show_before_days=1) == "show_before_days"
    lg.validate_input({**GOOD, "reset_days": 1, "show_before_days": 0}, AREAS, FLOORS)


def test_validate_snooze_default_limit():
    assert bad(snooze_days=366) == "snooze_days"
    assert bad(snooze_days=-1) == "snooze_days"
    lg.validate_input({**GOOD, "snooze_days": 365}, AREAS, FLOORS)


def test_validate_where():
    assert bad(where_kind="house", where_id="kitchen_example") == "where_id"
    lg.validate_input({**GOOD, "where_kind": "house", "where_id": None}, AREAS, FLOORS)
    assert bad(where_kind="area", where_id="gone") == "where_id"
    assert bad(where_kind="area", where_id=None) == "where_id"
    assert bad(where_kind="floor", where_id="kitchen_example") == "where_id"
    lg.validate_input({**GOOD, "where_kind": "floor", "where_id": "main_example"}, AREAS, FLOORS)
    assert bad(where_kind="garden") == "where_kind"


def test_validate_other_fields():
    assert bad(fixed_schedule="yes") == "fixed_schedule"
    assert bad(category_id="") == "category_id"


def test_validate_snooze_days_arg():
    assert lg.validate_snooze_days(1) == 1
    assert lg.validate_snooze_days(365) == 365
    for v in (0, 366, 1.5, "3", True):
        with pytest.raises(ValueError):
            lg.validate_snooze_days(v)


def test_clean_by():
    assert lg.clean_by(None) is None
    assert lg.clean_by("  ") is None
    assert lg.clean_by(" Robin ") == "Robin"
    assert lg.clean_by("x" * 60) == "x" * 60
    with pytest.raises(ValueError):
        lg.clean_by("x" * 61)
    with pytest.raises(ValueError):
        lg.clean_by(5)


def test_validate_category():
    assert lg.validate_category({"name": " Pets ", "icon": "paw"}) == {"name": "Pets", "icon": "paw", "sort": None}
    for data in ({"name": "", "icon": "paw"}, {"name": "x" * 41, "icon": "paw"}, {"name": "A", "icon": "nope"},
                 {"name": "A", "icon": "paw", "sort": "1"}):
        with pytest.raises(ValueError):
            lg.validate_category(data)


def test_validate_time():
    assert lg.validate_time("08:00") == "08:00"
    assert lg.validate_time("21:30:00") == "21:30"
    for v in ("8:00", "24:00", "12:60", "noon", 5):
        with pytest.raises(ValueError):
            lg.validate_time(v)


# ---- first_due (v0.31.1) -----------------------------------------------------------------------

TODAY = date(2026, 1, 5)


def bad_first_due(value):
    with pytest.raises(ValueError) as err:
        lg.validate_first_due(value, TODAY)
    assert err.value.args[0] == "first_due"
    assert "First due must be a date like 2026-10-02" in err.value.args[1]


def test_first_due_absent_means_default():
    assert lg.validate_first_due(None, TODAY) is None


def test_first_due_past_today_future_are_fine():
    assert lg.validate_first_due("2025-10-02", TODAY) == date(2025, 10, 2)
    assert lg.validate_first_due("2026-01-05", TODAY) == TODAY
    assert lg.validate_first_due("2026-07-04", TODAY) == date(2026, 7, 4)


def test_first_due_ten_year_limit():
    lg.validate_first_due((TODAY + timedelta(days=3650)).isoformat(), TODAY)
    lg.validate_first_due((TODAY - timedelta(days=3650)).isoformat(), TODAY)
    bad_first_due((TODAY + timedelta(days=3651)).isoformat())
    bad_first_due((TODAY - timedelta(days=3651)).isoformat())


@pytest.mark.parametrize("value", [
    "", "yesterday", "2026-13-01", "2026-02-30", "2026-1-5", "20261005", "2026/10/02",
    "2026-W40-4", " 2026-10-02", "2026-10-02 ", "2026-10-02T00:00", 20261002, True, 5.5, [], {},
])
def test_first_due_bad_format_or_type(value):
    bad_first_due(value)


def test_validate_input_leaves_first_due_out_of_the_fields():
    out = lg.validate_input({**GOOD, "first_due": "2026-10-02"}, AREAS, FLOORS)
    assert "first_due" not in out


# ---- person keys and photos ------------------------------------------------------------------


@pytest.mark.parametrize("key", [None, "person.robin", "person.robin_2", "name:robin", "name:mary-jane",
                                 "person." + "a" * 100, "name:" + "a" * 40])
def test_person_keys_that_pass(key):
    assert lg.validate_person(key) == key


@pytest.mark.parametrize("key", ["", "robin", "person.", "person.Robin", "person.robin\n", " name:robin", "name:Robin",
                                 "name:robin_b", "light.robin", "person." + "a" * 101, "name:" + "a" * 41, 5, True,
                                 ["person.robin"]])
def test_bad_person_keys(key):
    with pytest.raises(ValueError) as err:
        lg.validate_person(key)
    assert err.value.args == ("person", "Pick a person from the list.")


def test_a_move_is_from_a_name_to_a_person():
    assert lg.validate_move("name:kai", "person.kai_example") == ("name:kai", "person.kai_example")
    for bad in ("person.kai_example", "name:", "name:Kai", "kai", None, 5):
        with pytest.raises(ValueError) as err:
            lg.validate_move(bad, "person.kai_example")
        assert err.value.args == ("from_person", "Pick a person from the list."), bad
    for bad in ("name:kai", "person.", "person.Kai", "light.kai", None, 5):
        with pytest.raises(ValueError) as err:
            lg.validate_move("name:kai", bad)
        assert err.value.args == ("to_person", "Pick a person from the list."), bad


def test_validate_input_returns_person_only_when_sent():
    data = {"category_id": "cleaning", "where_kind": "house", "where_id": None, "name": "Gutters", "reset_days": 30}
    assert "person" not in lg.validate_input(data, set(), set())
    assert lg.validate_input({**data, "person": None}, set(), set())["person"] is None
    assert lg.validate_input({**data, "person": "name:robin"}, set(), set())["person"] == "name:robin"
    with pytest.raises(ValueError):
        lg.validate_input({**data, "person": "Robin"}, set(), set())


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def test_validate_photo_takes_a_jpeg_up_to_the_limit_or_none():
    assert lg.validate_photo(None) is None
    for size in (3, 1000, PHOTO_MAX):
        raw = b"\xff\xd8\xff" + bytes(size - 3)
        assert lg.validate_photo(_b64(raw)) == raw


@pytest.mark.parametrize("data", [
    _b64(b"\xff\xd8\xff" + bytes(PHOTO_MAX - 2)),  # one byte too big
    "A" * 2_000_000,
    _b64(b"\x89PNG\r\n\x1a\n" + bytes(20)),
    _b64(b'<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    _b64(b"\xff\xd8"), "", "not base64!", "/9j/ AAAA", "data:image/jpeg;base64,/9j/", "/9j/é",
    5, b"/9j/", ["/9j/"],
])
def test_validate_photo_refuses(data):
    with pytest.raises(ValueError) as err:
        lg.validate_photo(data)
    assert err.value.args == ("data", "That photo can't be used. Pick another.")
