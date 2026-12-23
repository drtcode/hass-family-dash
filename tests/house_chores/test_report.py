"""Report maths, on plain rows (no database): on-time, completion, lateness, grid, who, lists."""
from __future__ import annotations

from datetime import date

from custom_components.house_chores import report as rp
from custom_components.house_chores.logic import BUCKET_ORDER

TODAY = date(2026, 3, 31)


def row(i, chore="c1", state="done", due="2026-03-10", closed="2026-03-10", by="Robin", cat="cleaning",
        kind="area", where="kitchen_example", snoozes=0):
    return {"id": f"o{i}", "chore_id": chore, "due": due, "state": state, "snoozed_until": None,
            "snooze_count": snoozes, "closed_on": closed, "by": by, "category_id": cat,
            "where_kind": kind, "where_id": where}


def open_row(i, chore="c9", due="2026-03-20", cat="cleaning", kind="area", where="kitchen_example", snoozes=0):
    return row(i, chore, "open", due, None, None, cat, kind, where, snoozes)


def test_period_start_is_inclusive_days():
    assert rp.period_start(TODAY, 30) == date(2026, 3, 2)
    assert rp.period_start(TODAY, 365) == date(2025, 4, 1)


def test_counts_on_time_skipped_and_completion_inputs():
    closed = [
        row(1),                                              # on time
        row(2, closed="2026-03-09"),                         # early: on time
        row(3, due="2026-03-10", closed="2026-03-13"),       # 3 days late
        row(4, state="skipped", closed="2026-03-12"),
        row(5, closed="2026-02-01", due="2026-02-01"),       # before the period: ignored
    ]
    opened = [open_row(6, due="2026-03-20"),                 # 11 days overdue, due inside the period
              open_row(7, due="2026-03-31"),                 # due today: not overdue
              open_row(8, due="2026-01-01")]                 # overdue, but due before the period
    r = rp.build_report(30, TODAY, closed, opened, [])
    assert (r["done"], r["on_time"], r["skipped"]) == (3, 2, 1)
    assert (r["overdue_now"], r["overdue_in_period"]) == (2, 1)
    assert r["days"] == 30 and r["since"] == "2026-03-02" and r["today"] == "2026-03-31"
    # completion = done / (done + skipped + overdue in period) = 3 / 5, computed by the dash from these
    assert r["done"] + r["skipped"] + r["overdue_in_period"] == 5


def test_replaced_and_restart_left_out():
    closed = [row(1, state="replaced"), row(2, state="restart"), row(3)]
    r = rp.build_report(30, TODAY, closed, [], [])
    assert (r["done"], r["skipped"]) == (1, 0)
    assert r["grid"][0]["all"] == {"ok": 1, "total": 1}


def test_average_lateness_only_late_ones_and_none_when_all_on_time():
    late = [row(1, due="2026-03-10", closed="2026-03-12"), row(2, due="2026-03-10", closed="2026-03-15"), row(3)]
    assert rp.build_report(30, TODAY, late, [], [])["avg_late_days"] == 3.5
    assert rp.build_report(30, TODAY, [row(1)], [], [])["avg_late_days"] is None
    assert rp.build_report(30, TODAY, [], [], [])["avg_late_days"] is None


def test_grid_cells_per_place_and_category():
    closed = [
        row(1, cat="cleaning"), row(2, cat="cleaning", closed="2026-03-20"),     # kitchen: 1 ok, 1 late
        row(3, cat="yard", where="garden_example"),
        row(4, cat="cleaning", kind="house", where=None, state="skipped"),
    ]
    opened = [open_row(5, cat="yard", where="garden_example", due="2026-03-15")]
    grid = rp.build_report(30, TODAY, closed, opened, [])["grid"]
    by_place = {(g["where_kind"], g["where_id"]): g for g in grid}
    assert by_place[("area", "kitchen_example")]["by_category"] == {"cleaning": {"ok": 1, "total": 2}}
    assert by_place[("area", "garden_example")]["by_category"] == {"yard": {"ok": 1, "total": 2}}
    assert by_place[("area", "garden_example")]["all"] == {"ok": 1, "total": 2}
    assert by_place[("house", None)]["all"] == {"ok": 0, "total": 1}
    assert [(g["where_kind"], g["where_id"]) for g in grid] == [
        ("area", "garden_example"), ("area", "kitchen_example"), ("house", None)]


def test_who_counts_done_only_sorted():
    closed = [row(1, by="Sam"), row(2, by="Robin"), row(3, by="Sam"), row(4, by=None), row(5, by="Robin", state="skipped")]
    assert rp.build_report(30, TODAY, closed, [], [])["who"] == [{"by": "Sam", "done": 2}, {"by": "Robin", "done": 1}]


def test_lists_overdue_most_snoozed_recent_skips_and_history_cap():
    closed = [row(i, chore=f"s{i}", state="skipped", closed=f"2026-03-{10 + i:02d}") for i in range(1, 7)]
    closed.append(row(20, chore="c1", snoozes=2))
    opened = [open_row(30, chore="a", due="2026-03-20", snoozes=3), open_row(31, chore="b", due="2026-03-28"),
              open_row(32, chore="c", snoozes=1), open_row(33, chore="d", snoozes=1), open_row(34, chore="e", snoozes=1)]
    hist = [{"occurrence_id": str(i)} for i in range(20)]
    r = rp.build_report(30, TODAY, closed, opened, hist)
    assert r["overdue"][0] == {"chore_id": "a", "days_late": 11}
    assert [o["days_late"] for o in r["overdue"]] == sorted((o["days_late"] for o in r["overdue"]), reverse=True)
    assert r["most_snoozed"][:2] == [{"chore_id": "a", "count": 3}, {"chore_id": "c1", "count": 2}]
    assert len(r["most_snoozed"]) == 4
    assert [s["chore_id"] for s in r["recent_skips"]] == ["s6", "s5", "s4", "s3"]
    assert len(r["history"]) == 12


def test_empty_report_has_every_key():
    r = rp.build_report(90, TODAY, [], [], [])
    assert set(r) == {"days", "since", "today", "done", "on_time", "skipped", "overdue_now", "overdue_in_period",
                      "avg_late_days", "grid", "overdue", "most_snoozed", "recent_skips", "who", "history"}
    assert r["grid"] == [] and r["who"] == []


SNAP = {
    "today": "2026-01-10",
    "chores": [
        {"id": "a", "name": "Toilet", "show_before_days": 0}, {"id": "b", "name": "Oven", "show_before_days": 0},
        {"id": "c", "name": "Gutters", "show_before_days": 2}, {"id": "d", "name": "Filter", "show_before_days": 0},
        {"id": "e", "name": "Shower", "show_before_days": 0},
    ],
    "open": [
        {"chore_id": "a", "due": "2026-01-08", "snoozed_until": None},
        {"chore_id": "b", "due": "2026-01-10", "snoozed_until": None},
        {"chore_id": "c", "due": "2026-01-12", "snoozed_until": None},
        {"chore_id": "d", "due": "2026-01-20", "snoozed_until": None},
        {"chore_id": "e", "due": "2026-01-05", "snoozed_until": "2026-01-15"},
    ],
}


def test_classify_orders_by_bucket_then_due():
    got = rp.classify(SNAP)
    assert [(i["name"], i["bucket"]) for i in got] == [
        ("Toilet", "overdue"), ("Oven", "today"), ("Gutters", "soon"), ("Shower", "snoozed"), ("Filter", "later")]
    assert BUCKET_ORDER[0] == "overdue"


def test_summary_message():
    assert rp.summary_message(rp.classify(SNAP)) == "1 overdue, 1 due today: Toilet, Oven."
    only_soon = [i for i in rp.classify(SNAP) if i["bucket"] == "soon"]
    assert rp.summary_message(only_soon) is None
    many = [{"name": f"Chore {n}", "bucket": "overdue" if n < 3 else "today", "due": "2026-01-01", "id": str(n)} for n in range(8)]
    assert rp.summary_message(many) == "3 overdue, 5 due today: Chore 0, Chore 1, Chore 2, Chore 3, Chore 4 and 3 more."
    assert rp.summary_message([{"name": "Oven", "bucket": "today", "due": "x", "id": "1"}]) == "1 due today: Oven."


def urgent(name, person=None, bucket="today"):
    return {"id": name, "name": name, "due": "2026-01-01", "bucket": bucket, "person": person}


NAMES = {"person.robin": "Robin", "name:kai": "Kai", "person.gone": None}


def test_classify_carries_the_person():
    snap = {**SNAP, "chores": [{**SNAP["chores"][0], "person": "person.robin"}, *SNAP["chores"][1:]]}
    got = {i["name"]: i["person"] for i in rp.classify(snap)}
    assert got["Toilet"] == "person.robin" and got["Oven"] is None


def test_summary_message_names_who_each_chore_is_for():
    one = [urgent("Toilet", "person.robin", "overdue"), urgent("Oven")]
    assert rp.summary_message(one, NAMES) == "1 overdue, 1 due today: Toilet (Robin), Oven."
    mix = [urgent("Toilet", "person.robin"), urgent("Oven"), urgent("Gutters", "name:kai"),
           urgent("Filter", "person.gone"), urgent("Shower", "person.unknown")]
    assert rp.summary_message(mix, NAMES) == "5 due today: Toilet (Robin), Oven, Gutters (Kai), Filter, Shower."
    assert rp.summary_message([urgent("Oven")], NAMES) == "1 due today: Oven."
    many = [urgent(f"Chore {n}", "person.robin") for n in range(7)]
    assert rp.summary_message(many, NAMES) == (
        "7 due today: Chore 0 (Robin), Chore 1 (Robin), Chore 2 (Robin), Chore 3 (Robin), Chore 4 (Robin) and 2 more.")


def test_first_name():
    assert rp.first_name("person.robin", "Robin Example") == "Robin"
    assert rp.first_name("name:kai", None) == "Kai"
    assert rp.first_name("name:mary-jane", None) == "Mary"
    assert rp.first_name("person.robin", None) is None   # no such person
    assert rp.first_name("person.robin", "  ") is None
    assert rp.first_name("name:", None) is None
    assert rp.first_name(None, "Robin") is None


def credited(person="person.robin", late=False):
    return {"person": person, "due": "2026-03-10", "closed_on": "2026-03-11" if late else "2026-03-10"}


def test_streaks_newest_first():
    assert rp.streaks([]) == {}
    assert rp.streaks([credited(), credited(), credited()]) == {"person.robin": 3}
    assert rp.streaks([credited(), credited(), credited(late=True), credited()]) == {"person.robin": 2}
    assert rp.streaks([credited(late=True), credited(), credited()]) == {"person.robin": 0}


def test_streaks_per_person():
    rows = [credited(), credited("name:sam", late=True), credited(), credited("name:sam")]
    assert rp.streaks(rows) == {"person.robin": 2, "name:sam": 0}


def test_streaks_done_early_or_on_the_due_day_is_on_time():
    early = {"person": "person.robin", "due": "2026-03-10", "closed_on": "2026-03-01"}
    assert rp.streaks([credited(), early]) == {"person.robin": 2}
