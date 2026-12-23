"""The chore report: pure maths over rows the store hands over (no Home Assistant, no I/O).

Definitions (plan section 5.7), so the dash and the tests mean the same thing:
- done / skipped: occurrences closed in the period (replaced and restarts are left out).
- on time: done with closed_on <= due.
- overdue now: open occurrences with due < today (all of them, however old).
- overdue in period: open occurrences with since <= due < today. They count against completion.
- completion = done / (done + skipped + overdue in period).
- average lateness: mean days late of the done occurrences that were late; None when none were.
- grid cell: ok = on-time done, total = done + skipped + overdue in period, per place and category.
- streak: how many chores credited to a person in a row, newest first, were done on time. A late
  one starts it again at 0. Not tied to a period.
"""
from __future__ import annotations

from datetime import date, timedelta

from .logic import parse_date

TOP_SNOOZED = 4
RECENT_SKIPS = 4
HISTORY_ROWS = 12


def period_start(today: date, days: int) -> date:
    """First day of a period of `days` calendar days ending today."""
    return today - timedelta(days=days - 1)


def build_report(days: int, today: date, closed: list[dict], opened: list[dict], history: list[dict]) -> dict:
    """ChoreReport. `closed` holds done/skipped rows closed since the period start, `opened` every
    open occurrence of an active chore, `history` the newest history items (any kinds)."""
    since = period_start(today, days)
    since_s, today_s = since.isoformat(), today.isoformat()

    done = [r for r in closed if r["state"] == "done" and since_s <= r["closed_on"] <= today_s]
    skipped = [r for r in closed if r["state"] == "skipped" and since_s <= r["closed_on"] <= today_s]
    on_time = [r for r in done if r["closed_on"] <= r["due"]]
    late_days = [
        (parse_date(r["closed_on"]) - parse_date(r["due"])).days for r in done if r["closed_on"] > r["due"]
    ]
    overdue_now = [r for r in opened if r["due"] < today_s]
    overdue_in_period = [r for r in overdue_now if r["due"] >= since_s]

    grid: dict[tuple[str, str | None], dict] = {}

    def cell(row: dict, ok: bool) -> None:
        entry = grid.setdefault(
            (row["where_kind"], row["where_id"]),
            {"where_kind": row["where_kind"], "where_id": row["where_id"], "by_category": {},
             "all": {"ok": 0, "total": 0}},
        )
        cat = entry["by_category"].setdefault(row["category_id"], {"ok": 0, "total": 0})
        for c in (cat, entry["all"]):
            c["total"] += 1
            c["ok"] += 1 if ok else 0

    for r in done:
        cell(r, r["closed_on"] <= r["due"])
    for r in skipped + overdue_in_period:
        cell(r, False)

    snoozes: dict[str, int] = {}
    for r in [*closed, *opened]:
        if r["snooze_count"] and (r["state"] == "open" or since_s <= r["closed_on"] <= today_s):
            snoozes[r["chore_id"]] = snoozes.get(r["chore_id"], 0) + r["snooze_count"]

    who: dict[str, int] = {}
    for r in done:
        if r["by"]:
            who[r["by"]] = who.get(r["by"], 0) + 1

    return {
        "days": days,
        "since": since_s,
        "today": today_s,
        "done": len(done),
        "on_time": len(on_time),
        "skipped": len(skipped),
        "overdue_now": len(overdue_now),
        "overdue_in_period": len(overdue_in_period),
        "avg_late_days": round(sum(late_days) / len(late_days), 1) if late_days else None,
        "grid": [grid[k] for k in sorted(grid, key=lambda k: (k[0], k[1] or ""))],
        "overdue": sorted(
            ({"chore_id": r["chore_id"], "days_late": (today - parse_date(r["due"])).days} for r in overdue_now),
            key=lambda x: (-x["days_late"], x["chore_id"]),
        ),
        "most_snoozed": [
            {"chore_id": k, "count": v}
            for k, v in sorted(snoozes.items(), key=lambda kv: (-kv[1], kv[0]))[:TOP_SNOOZED]
        ],
        "recent_skips": [
            {"chore_id": r["chore_id"], "closed_on": r["closed_on"]}
            for r in sorted(skipped, key=lambda r: (r["closed_on"], r["id"]), reverse=True)[:RECENT_SKIPS]
        ],
        "who": [
            {"by": k, "done": v} for k, v in sorted(who.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        "history": history[:HISTORY_ROWS],
    }


def streaks(rows: list[dict]) -> dict[str, int]:
    """{person key: n} from the credited Dones ({person, due, closed_on}), newest first.

    Everyone with a row has an entry, 0 when their newest one was late.
    """
    out: dict[str, int] = {}
    ended: set[str] = set()
    for r in rows:
        person = r["person"]
        out.setdefault(person, 0)
        if person in ended:
            continue
        if r["closed_on"] <= r["due"]:
            out[person] += 1
        else:
            ended.add(person)
    return out


def classify(snapshot: dict) -> list[dict]:
    """Every open occurrence with its chore and bucket, most urgent first.

    Order: overdue, today, soon, snoozed, later; then due date; then name. Used by the sensors and
    the daily summary, which count only what the dash shows as visible.
    """
    from .logic import BUCKET_ORDER, bucket  # local: keeps the module's import list short

    today = parse_date(snapshot["today"])
    chores = {c["id"]: c for c in snapshot["chores"]}
    out = []
    for occ in snapshot["open"]:
        chore = chores.get(occ["chore_id"])
        if chore is None:
            continue
        b = bucket(
            today, parse_date(occ["due"]), chore["show_before_days"],
            parse_date(occ["snoozed_until"]) if occ["snoozed_until"] else None,
        )
        out.append({"id": chore["id"], "name": chore["name"], "due": occ["due"], "bucket": b,
                    "person": chore.get("person")})
    out.sort(key=lambda x: (BUCKET_ORDER.index(x["bucket"]), x["due"], x["name"].lower()))
    return out


def first_name(key: str | None, friendly_name: str | None) -> str | None:
    """The name the summary writes after a chore. None when there is none: never an id.

    A `person.` key takes the first word of that person's name. A `name:` key has no person in Home
    Assistant, so the key is all there is: its part after `name:`, up to the first `-`.
    """
    if not key:
        return None
    if key.startswith("name:"):
        return key[len("name:"):].split("-")[0].capitalize() or None
    words = (friendly_name or "").split()
    return words[0] if words else None


def summary_message(items: list[dict], names: dict[str, str | None] | None = None) -> str | None:
    """'3 overdue, 2 due today: Toilet (Robin), Oven and 1 more.' None when nothing is overdue or due today.

    `names` maps a person key to a first name (`first_name`). A chore without one stands alone.
    """
    urgent = [i for i in items if i["bucket"] in ("overdue", "today")]
    if not urgent:
        return None
    late = sum(1 for i in urgent if i["bucket"] == "overdue")
    now = len(urgent) - late
    counts = ", ".join(p for p in (f"{late} overdue" if late else "", f"{now} due today" if now else "") if p)
    def label(item: dict) -> str:
        who = (names or {}).get(item.get("person"))
        return f"{item['name']} ({who})" if who else item["name"]

    text = ", ".join(label(i) for i in urgent[:5])
    if len(urgent) > 5:
        text += f" and {len(urgent) - 5} more"
    return f"{counts}: {text}."
