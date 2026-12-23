"""Pure date rules and input checks for House chores (no Home Assistant, no I/O).

Why it is separate: every rule in the plan's section 2 lives here so it can be tested without a
running Home Assistant, and so the store, the websocket commands and the services all apply the
same rule. Dates are whole days (datetime.date) in Home Assistant's configured time zone; the
caller decides what "today" is and passes it in.
"""
from __future__ import annotations

import base64
import re
from datetime import date, timedelta
from typing import Any

from .const import (
    BY_MAX,
    CATEGORY_NAME_MAX,
    CATEGORY_NAME_MIN,
    DESCRIPTION_MAX,
    ICON_KEYS,
    NAME_MAX,
    NAME_MIN,
    PERSON_KEY,
    PHOTO_MAX,
    RESET_MAX,
    RESET_MIN,
    SNOOZE_DEFAULT_MAX,
    SNOOZE_MAX,
    SNOOZE_MIN,
)

BUCKET_ORDER = ("overdue", "today", "soon", "snoozed", "later")


def next_due(today: date, old_due: date, reset_days: int, fixed: bool) -> date:
    """The due date of the next occurrence after one is done.

    Normal: today + reset. Fixed schedule: old due + reset, and while that is still in the
    past keep adding reset until it is today or later.
    """
    if not fixed:
        return today + timedelta(days=reset_days)
    step = timedelta(days=reset_days)
    d = old_due + step
    while d < today:
        d += step
    return d


def snooze_until(today: date, due: date, days: int) -> date:
    """Hide the open occurrence until max(due, today) + days. The due date itself never moves."""
    return max(due, today) + timedelta(days=days)


def show_from(due: date, show_before: int, snoozed_until: date | None) -> date:
    """The first day the occurrence is visible."""
    if snoozed_until is not None:
        return snoozed_until
    return due - timedelta(days=show_before)


def bucket(today: date, due: date, show_before: int, snoozed_until: date | None) -> str:
    """overdue | today | soon when visible; snoozed | later when hidden."""
    if today >= show_from(due, show_before, snoozed_until):
        if today > due:
            return "overdue"
        if today == due:
            return "today"
        return "soon"
    return "snoozed" if snoozed_until is not None else "later"


def parse_date(value: str) -> date:
    """'YYYY-MM-DD' to a date; ValueError(field, message) when it is not one."""
    try:
        if not isinstance(value, str) or len(value) != 10:
            raise ValueError
        return date.fromisoformat(value)
    except ValueError:
        raise ValueError("date", "Dates look like 2026-01-31.") from None


def _int(data: dict, key: str, default: int | None, lo: int, hi: int, label: str) -> int:
    value = data.get(key, default)
    if value is None or isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(key, f"{label} must be a whole number.")
    if value < lo or value > hi:
        raise ValueError(key, f"{label} must be between {lo} and {hi}.")
    return value


_PERSON = re.compile(PERSON_KEY)
PERSON_MESSAGE = "Pick a person from the list."


def validate_person(value: Any) -> str | None:
    """A person key, or None for nobody (a chore for anyone, a Done credited to no one)."""
    if value is None:
        return None
    # fullmatch, not ^...$: `$` would also let a trailing newline through
    if not isinstance(value, str) or not _PERSON.fullmatch(value):
        raise ValueError("person", PERSON_MESSAGE)
    return value


def validate_move(from_person: Any, to_person: Any) -> tuple[str, str]:
    """The two keys of a person move: someone listed by name only, to their Home Assistant person."""
    if not isinstance(from_person, str) or not _PERSON.fullmatch(from_person) or not from_person.startswith("name:"):
        raise ValueError("from_person", PERSON_MESSAGE)
    if not isinstance(to_person, str) or not _PERSON.fullmatch(to_person) or not to_person.startswith("person."):
        raise ValueError("to_person", PERSON_MESSAGE)
    return from_person, to_person


JPEG_START = b"\xff\xd8\xff"
PHOTO_MESSAGE = "That photo can't be used. Pick another."
_PHOTO_TEXT_MAX = (PHOTO_MAX + 2) // 3 * 4  # base64 of PHOTO_MAX bytes


def validate_photo(data: Any) -> bytes | None:
    """The bytes of a base64 JPEG, or None to remove the photo. The text length is checked first,
    so an oversized upload is never decoded."""
    if data is None:
        return None
    if isinstance(data, str) and len(data) <= _PHOTO_TEXT_MAX:
        try:
            raw = base64.b64decode(data, validate=True)
        except ValueError:
            raw = b""
        if len(raw) <= PHOTO_MAX and raw.startswith(JPEG_START):
            return raw
    raise ValueError("data", PHOTO_MESSAGE)


def validate_input(data: dict, area_ids: set[str], floor_ids: set[str]) -> dict:
    """Check a ChoreInput and return it cleaned. Raises ValueError(field, message).

    Unknown keys are ignored. The category's existence is checked by the store. `person` is in the
    answer only when it was in `data`: an edit from an older dash must not clear the stored one.
    """
    name = data.get("name")
    if not isinstance(name, str):
        raise ValueError("name", "Give the chore a name.")
    name = name.strip()
    if not NAME_MIN <= len(name) <= NAME_MAX:
        raise ValueError("name", f"The name needs 1 to {NAME_MAX} characters.")
    description = data.get("description", "")
    if description is None:
        description = ""
    if not isinstance(description, str):
        raise ValueError("description", "The description must be text.")
    description = description.strip()
    if len(description) > DESCRIPTION_MAX:
        raise ValueError("description", f"The description can have up to {DESCRIPTION_MAX} characters.")
    category_id = data.get("category_id")
    if not isinstance(category_id, str) or not category_id:
        raise ValueError("category_id", "Pick a category.")
    reset_days = _int(data, "reset_days", None, RESET_MIN, RESET_MAX, "Every N days")
    show_before = _int(data, "show_before_days", 0, 0, reset_days - 1, "Show early")
    snooze_days = _int(data, "snooze_days", 0, 0, SNOOZE_DEFAULT_MAX, "Snooze default")
    fixed = data.get("fixed_schedule", False)
    if not isinstance(fixed, bool):
        raise ValueError("fixed_schedule", "Fixed schedule is on or off.")
    kind = data.get("where_kind")
    where_id = data.get("where_id")
    if kind == "house":
        if where_id is not None:
            raise ValueError("where_id", "A whole-house chore has no room.")
    elif kind == "area":
        if not isinstance(where_id, str) or where_id not in area_ids:
            raise ValueError("where_id", "That room does not exist. Pick another.")
    elif kind == "floor":
        if not isinstance(where_id, str) or where_id not in floor_ids:
            raise ValueError("where_id", "That floor does not exist. Pick another.")
    else:
        raise ValueError("where_kind", "Pick where the chore is.")
    out = {
        "category_id": category_id,
        "where_kind": kind,
        "where_id": where_id,
        "name": name,
        "description": description,
        "reset_days": reset_days,
        "show_before_days": show_before,
        "snooze_days": snooze_days,
        "fixed_schedule": fixed,
    }
    if "person" in data:
        out["person"] = validate_person(data["person"])
    return out


_ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
FIRST_DUE_RANGE_DAYS = 3650
FIRST_DUE_MESSAGE = "First due must be a date like 2026-10-02, within ten years of today."


def validate_first_due(value: Any, today: date, field: str = "first_due") -> date | None:
    """The optional first due date of a new chore (or `next_due` when an edit moves the open one). None (or absent)
    means no date given: today + every N days for a new chore, and no move for an edit.

    Raises ValueError(field, message) for anything that is not a real 'YYYY-MM-DD' date within
    3650 days before or after today. A past date is fine: the chore starts overdue.
    """
    if value is None:
        return None
    try:
        if not isinstance(value, str) or not _ISO_DATE.fullmatch(value):  # no week dates like 2026-W40-4
            raise ValueError
        due = date.fromisoformat(value)
    except ValueError:
        raise ValueError(field, FIRST_DUE_MESSAGE) from None
    if abs((due - today).days) > FIRST_DUE_RANGE_DAYS:
        raise ValueError(field, FIRST_DUE_MESSAGE)
    return due


def validate_snooze_days(days: Any) -> int:
    """Snooze days, 1 to 365."""
    if isinstance(days, bool) or not isinstance(days, int) or not SNOOZE_MIN <= days <= SNOOZE_MAX:
        raise ValueError("days", f"Snooze for {SNOOZE_MIN} to {SNOOZE_MAX} days.")
    return days


def clean_by(by: Any) -> str | None:
    """Free-text 'who did it': trimmed, 0 to 60 characters; None when empty."""
    if by is None:
        return None
    if not isinstance(by, str):
        raise ValueError("by", "The name must be text.")
    by = by.strip()
    if len(by) > BY_MAX:
        raise ValueError("by", f"The name can have up to {BY_MAX} characters.")
    return by or None


def validate_category(data: dict) -> dict:
    """Check a category (name 1 to 40, a known icon). Returns {name, icon, sort|None}."""
    name = data.get("name")
    if not isinstance(name, str) or not CATEGORY_NAME_MIN <= len(name.strip()) <= CATEGORY_NAME_MAX:
        raise ValueError("name", f"The category name needs 1 to {CATEGORY_NAME_MAX} characters.")
    icon = data.get("icon")
    if icon not in ICON_KEYS:
        raise ValueError("icon", "Pick one of the icons.")
    sort = data.get("sort")
    if sort is not None and (isinstance(sort, bool) or not isinstance(sort, int)):
        raise ValueError("sort", "Sort must be a whole number.")
    return {"name": name.strip(), "icon": icon, "sort": sort}


def validate_time(value: Any) -> str:
    """'HH:MM' (a trailing ':SS' is dropped)."""
    if isinstance(value, str):
        parts = value.split(":")
        if len(parts) in (2, 3) and all(p.isdigit() and len(p) == 2 for p in parts):
            h, m = int(parts[0]), int(parts[1])
            if h < 24 and m < 60:
                return f"{parts[0]}:{parts[1]}"
    raise ValueError("summary_time", "Times look like 08:00.")
