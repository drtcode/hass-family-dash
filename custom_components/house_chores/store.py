"""SQLite storage for House chores: schema, migrations, and every read and write.

Why SQLite: chores need history (the report) and undo, which Home Assistant's entity state
can't hold, and Python ships sqlite3, so there is no new requirement. The file lives in the HA
config folder, so backups include it.

Everything here is synchronous and opens its own connection per call: the integration runs each
call with hass.async_add_executor_job, never on the event loop. SQL is parameterised only; no
value is ever formatted into a statement. The caller passes today (the house date) and now
(a UTC datetime), so this file never reads a clock and tests can use any date.
"""
from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from typing import Any, Iterator

from .const import (
    CATEGORIES_MAX,
    DEFAULT_SUMMARY_TIME,
    ERR_INVALID,
    ERR_NOT_FOUND,
    ERR_NOT_OPEN,
    ERR_STORAGE,
    ERR_UNDO_EXPIRED,
    HISTORY_LIMIT_MAX,
    SEED_CATEGORIES,
    UNDO_SECONDS,
)
from .logic import next_due, parse_date, snooze_until
from .report import streaks

# The newest version this code writes. A file below it is copied before the first upgrade step: a later schema change only raises this.
SCHEMA_VERSION = 2

SCHEMA_V1 = """
CREATE TABLE schema_version (version INTEGER NOT NULL);
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE chores (
  id TEXT PRIMARY KEY, category_id TEXT NOT NULL REFERENCES categories(id),
  where_kind TEXT NOT NULL CHECK (where_kind IN ('area','floor','house')), where_id TEXT,
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  reset_days INTEGER NOT NULL, show_before_days INTEGER NOT NULL DEFAULT 0, snooze_days INTEGER NOT NULL DEFAULT 0,
  fixed_schedule INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE occurrences (
  id TEXT PRIMARY KEY, chore_id TEXT NOT NULL REFERENCES chores(id), due TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open','done','skipped','replaced')),
  snoozed_until TEXT, snooze_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, closed_at TEXT, closed_on TEXT, closed_by TEXT, closed_user TEXT);
CREATE UNIQUE INDEX one_open ON occurrences(chore_id) WHERE state = 'open';
CREATE INDEX occ_due ON occurrences(due);
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL,
  chore_id TEXT, occurrence_id TEXT, by TEXT, user_id TEXT, data TEXT NOT NULL DEFAULT '{}');
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

# Version 2: assigned people, who a Done counts for, and photos. Only additions, because the updater
# can take an install back: the version 1 code must still read and write this file.
# ev_occ serves the streak order, which is read for every snapshot.
SCHEMA_V2 = """
ALTER TABLE chores ADD COLUMN person TEXT;
ALTER TABLE occurrences ADD COLUMN done_person TEXT;
CREATE TABLE photos (chore_id TEXT PRIMARY KEY REFERENCES chores(id), ver TEXT NOT NULL, data BLOB NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX occ_done_person ON occurrences(done_person) WHERE done_person IS NOT NULL;
CREATE INDEX ev_occ ON events(occurrence_id);
"""

CHORE_FIELDS = (
    "id", "category_id", "where_kind", "where_id", "name", "description", "reset_days",
    "show_before_days", "snooze_days", "fixed_schedule", "active", "person",
)
UNDOABLE = ("done", "skip", "snooze", "restart")


class StoreError(Exception):
    """A failure the dash can show: .code is one of the ERR_* codes, .message is plain words."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _id() -> str:
    return uuid.uuid4().hex


def _ts(now: datetime) -> str:
    return now.isoformat(timespec="seconds")


def _statements(script: str) -> list[str]:
    """One statement each, so a migration runs inside our transaction (executescript would commit)."""
    return [s for s in script.split(";\n") if s.strip()]


def _version(conn: sqlite3.Connection) -> int:
    """The schema version of the file; 0 when it is empty."""
    has = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_version'").fetchone()
    return conn.execute("SELECT MAX(version) FROM schema_version").fetchone()[0] if has else 0


def _chore_dict(row: sqlite3.Row) -> dict:
    out = {k: row[k] for k in CHORE_FIELDS}
    out["fixed_schedule"] = bool(out["fixed_schedule"])
    out["active"] = bool(out["active"])
    return out


def _occ_dict(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"], "chore_id": row["chore_id"], "due": row["due"], "state": row["state"],
        "snoozed_until": row["snoozed_until"], "snooze_count": row["snooze_count"],
    }


class ChoreStore:
    """One SQLite file. Cheap to create; connections are opened per call."""

    def __init__(self, path: str) -> None:
        self.path = path

    # ---- connections ---------------------------------------------------------------------

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        # A removed photo's bytes are overwritten, so later backups don't hold the picture.
        conn.execute("PRAGMA secure_delete=ON")
        return conn

    @contextmanager
    def _read(self) -> Iterator[sqlite3.Connection]:
        conn = None
        try:
            conn = self._connect()
            yield conn
        except sqlite3.Error as err:
            raise StoreError(ERR_STORAGE, "Chores could not be read.") from err
        finally:
            if conn is not None:
                conn.close()

    @contextmanager
    def _tx(self) -> Iterator[sqlite3.Connection]:
        """One write transaction: all of it lands, or none of it does."""
        conn = None
        try:
            conn = self._connect()
            conn.execute("BEGIN IMMEDIATE")
            try:
                yield conn
            except BaseException:
                conn.execute("ROLLBACK")
                raise
            conn.execute("COMMIT")
        except sqlite3.Error as err:
            raise StoreError(ERR_STORAGE, "Chores could not be saved.") from err
        finally:
            if conn is not None:
                conn.close()

    # ---- schema --------------------------------------------------------------------------

    def init(self, now: datetime) -> None:
        """Create or migrate the file, one version at a time, and seed the first run."""
        with self._read() as conn:
            version = _version(conn)
        if 1 <= version < SCHEMA_VERSION:  # a new file has nothing to keep, an up-to-date one nothing to upgrade
            self._copy_before_upgrade()
        if version < 1:
            self._create_v1()
        if version < 2:
            self._migrate_v2()
        with self._tx() as conn:  # v0.35.0, after an install is taken back, archives without knowing the photos table
            conn.execute("DELETE FROM photos WHERE chore_id IN (SELECT id FROM chores WHERE active = 0)")

    def _copy_before_upgrade(self) -> None:
        """Keep the file as it is, in one file beside it (house_chores.before-upgrade.db). No copy, no upgrade: a failure raises.

        There is one copy, which the next upgrade replaces. It is made beside its place and moved in whole, so a half-made one never
        replaces a good one.
        """
        copy = os.path.splitext(self.path)[0] + ".before-upgrade.db"
        part = copy + ".part"
        try:
            if os.path.exists(part):
                os.remove(part)
            src = self._connect()
            try:
                dst = sqlite3.connect(part, isolation_level=None)
                try:
                    src.backup(dst)  # through SQLite, so rows still in the WAL file are in it
                    dst.execute("PRAGMA journal_mode=DELETE")  # one file, with no -wal beside it
                finally:
                    dst.close()
            finally:
                src.close()
            os.replace(part, copy)
        except (OSError, sqlite3.Error) as err:
            raise StoreError(ERR_STORAGE, "Chores could not be copied before the upgrade.") from err

    def _create_v1(self) -> None:
        with self._tx() as conn:
            if _version(conn) >= 1:  # read again now that we hold the write lock
                return
            for statement in _statements(SCHEMA_V1):
                conn.execute(statement)
            conn.execute("INSERT INTO schema_version (version) VALUES (1)")
            for i, (name, icon) in enumerate(SEED_CATEGORIES):
                conn.execute(
                    "INSERT INTO categories (id, name, icon, sort) VALUES (?, ?, ?, ?)",
                    (name.lower(), name, icon, i),
                )
            for key, value in (
                ("summary_enabled", "false"),
                ("summary_time", DEFAULT_SUMMARY_TIME),
                ("summary_targets", "[]"),
            ):
                conn.execute("INSERT INTO settings (key, value) VALUES (?, ?)", (key, value))

    def _migrate_v2(self) -> None:
        with self._tx() as conn:
            if _version(conn) >= 2:
                return
            for statement in _statements(SCHEMA_V2):
                conn.execute(statement)
            conn.execute("INSERT INTO schema_version (version) VALUES (2)")

    # ---- reads ---------------------------------------------------------------------------

    def _settings(self, conn: sqlite3.Connection) -> dict:
        raw = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings")}
        try:
            targets = [t for t in json.loads(raw.get("summary_targets", "[]")) if isinstance(t, str)]
        except ValueError:
            targets = []
        return {
            "summary_enabled": raw.get("summary_enabled") == "true",
            "summary_time": raw.get("summary_time", DEFAULT_SUMMARY_TIME),
            "summary_targets": targets,
        }

    def snapshot(self, today: date) -> dict:
        """Everything the dash draws, without `rev` (the caller adds it)."""
        with self._read() as conn:
            categories = [
                {"id": r["id"], "name": r["name"], "icon": r["icon"], "sort": r["sort"]}
                for r in conn.execute("SELECT * FROM categories WHERE archived = 0 ORDER BY sort, name, id")
            ]
            chores = [
                {**_chore_dict(r), "photo": r["photo"]}  # a version id, never the picture
                for r in conn.execute(
                    "SELECT c.*, p.ver AS photo FROM chores c LEFT JOIN photos p ON p.chore_id = c.id "
                    "WHERE c.active = 1 ORDER BY c.created_at, c.name, c.id"
                )
            ]
            opens = [
                _occ_dict(r)
                for r in conn.execute(
                    "SELECT o.* FROM occurrences o JOIN chores c ON c.id = o.chore_id "
                    "WHERE o.state = 'open' AND c.active = 1 ORDER BY o.due, o.id"
                )
            ]
            return {
                "today": today.isoformat(),
                "categories": categories,
                "chores": chores,
                "open": opens,
                "streaks": self._streaks(conn),
                "settings": self._settings(conn),
            }

    def _streaks(self, conn: sqlite3.Connection) -> dict[str, int]:
        # Newest first by the newest `done` event: closed_at has whole seconds only. Archived chores count.
        return streaks([
            dict(r) for r in conn.execute(
                "SELECT o.done_person AS person, o.due, o.closed_on FROM occurrences o "
                "WHERE o.done_person IS NOT NULL AND o.state = 'done' "
                "ORDER BY (SELECT MAX(e.id) FROM events e WHERE e.occurrence_id = o.id AND e.kind = 'done') DESC"
            )
        ])

    def photo(self, chore_id: str) -> tuple[str, bytes]:
        """(version id, JPEG bytes) of a chore's photo."""
        with self._read() as conn:
            row = conn.execute(
                "SELECT p.ver, p.data FROM photos p JOIN chores c ON c.id = p.chore_id "
                "WHERE p.chore_id = ? AND c.active = 1", (chore_id,)).fetchone()
        if row is None:
            raise StoreError(ERR_NOT_FOUND, "That chore has no photo.")
        return row["ver"], bytes(row["data"])

    def open_occurrence_id(self, chore_id: str) -> str | None:
        """The open occurrence of a chore, for services that name the chore."""
        with self._read() as conn:
            row = conn.execute(
                "SELECT id FROM occurrences WHERE chore_id = ? AND state = 'open'", (chore_id,)
            ).fetchone()
        return row["id"] if row else None

    def history(
        self, since: str, until: str | None = None, chore_id: str | None = None, limit: int | None = None
    ) -> list[dict]:
        """Closed occurrences and restarts, newest first, closed_on between since and until."""
        parse_date(since)
        if until is not None:
            parse_date(until)
        cap = HISTORY_LIMIT_MAX if limit is None else max(1, min(limit, HISTORY_LIMIT_MAX))
        hi = until or "9999-12-31"
        items: list[tuple[str, int, dict]] = []  # (closed_on, event id, item): newest first
        with self._read() as conn:
            sql = (
                "SELECT o.*, c.name AS chore_name, c.category_id, c.where_kind, c.where_id, "
                "(SELECT MAX(e.id) FROM events e WHERE e.occurrence_id = o.id "
                "AND e.kind IN ('done', 'skip', 'archive')) AS seq "
                "FROM occurrences o JOIN chores c ON c.id = o.chore_id "
                "WHERE o.state != 'open' AND o.closed_on >= ? AND o.closed_on <= ?"
            )
            args: list[Any] = [since, hi]
            if chore_id is not None:
                sql += " AND o.chore_id = ?"
                args.append(chore_id)
            for r in conn.execute(sql, args):
                items.append((r["closed_on"], r["seq"] or 0, {
                    "occurrence_id": r["id"], "chore_id": r["chore_id"], "chore_name": r["chore_name"],
                    "category_id": r["category_id"], "where_kind": r["where_kind"], "where_id": r["where_id"],
                    "due": r["due"], "closed_on": r["closed_on"], "state": r["state"],
                    "by": r["closed_by"], "snooze_count": r["snooze_count"],
                }))
            sql = (
                "SELECT e.*, c.name AS chore_name, c.category_id, c.where_kind, c.where_id "
                "FROM events e JOIN chores c ON c.id = e.chore_id WHERE e.kind = 'restart'"
            )
            args = []
            if chore_id is not None:
                sql += " AND e.chore_id = ?"
                args.append(chore_id)
            for r in conn.execute(sql, args):
                data = json.loads(r["data"])
                on = data.get("on")
                if data.get("undone") or not on or on < since or on > hi:
                    continue
                items.append((on, r["id"], {
                    "occurrence_id": r["occurrence_id"], "chore_id": r["chore_id"],
                    "chore_name": r["chore_name"], "category_id": r["category_id"],
                    "where_kind": r["where_kind"], "where_id": r["where_id"],
                    "due": data.get("old_due", on), "closed_on": on, "state": "restart",
                    "by": r["by"], "snooze_count": data.get("snooze_count", 0),
                }))
        items.sort(key=lambda t: (t[0], t[1]), reverse=True)
        return [t[2] for t in items[:cap]]

    def report_rows(self, since: str) -> tuple[list[dict], list[dict]]:
        """(closed, open) rows for the report. Closed: done and skipped since `since`."""
        with self._read() as conn:
            base = (
                "SELECT o.id, o.chore_id, o.due, o.state, o.snoozed_until, o.snooze_count, o.closed_on, "
                "o.closed_by AS by, c.category_id, c.where_kind, c.where_id "
                "FROM occurrences o JOIN chores c ON c.id = o.chore_id "
            )
            closed = [
                dict(r) for r in conn.execute(
                    base + "WHERE o.state IN ('done', 'skipped') AND o.closed_on >= ?", (since,)
                )
            ]
            opened = [
                dict(r) for r in conn.execute(base + "WHERE o.state = 'open' AND c.active = 1")
            ]
        return closed, opened

    # ---- writes: actions -----------------------------------------------------------------

    def _log(self, conn: sqlite3.Connection, now: datetime, kind: str, chore_id: str | None,
             occurrence_id: str | None, by: str | None, user_id: str | None, data: dict) -> int:
        cur = conn.execute(
            "INSERT INTO events (at, kind, chore_id, occurrence_id, by, user_id, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (_ts(now), kind, chore_id, occurrence_id, by, user_id, json.dumps(data)),
        )
        return int(cur.lastrowid)

    def act(self, occurrence_id: str, action: str, today: date, now: datetime, by: str | None,
            user_id: str | None, days: int | None = None, person: str | None = None) -> int:
        """done, skip, snooze or restart the open occurrence. Returns the action id (the event id).

        person is who a done counts for (a person key, already checked); the other actions ignore it."""
        with self._tx() as conn:
            occ = conn.execute("SELECT * FROM occurrences WHERE id = ?", (occurrence_id,)).fetchone()
            if occ is None:
                raise StoreError(ERR_NOT_FOUND, "That chore is no longer there.")
            if occ["state"] != "open":
                raise StoreError(ERR_NOT_OPEN, "That chore was already closed.")
            chore = conn.execute("SELECT * FROM chores WHERE id = ?", (occ["chore_id"],)).fetchone()
            due = date.fromisoformat(occ["due"])
            on = today.isoformat()
            if action in ("done", "skip"):
                state = "done" if action == "done" else "skipped"
                conn.execute(
                    "UPDATE occurrences SET state = ?, closed_at = ?, closed_on = ?, closed_by = ?, closed_user = ?, "
                    "done_person = ? WHERE id = ?",
                    (state, _ts(now), on, by, user_id, person if action == "done" else None, occurrence_id))
                new_due = next_due(today, due, chore["reset_days"], bool(chore["fixed_schedule"]) and action == "done")
                new_id = _id()
                conn.execute(
                    "INSERT INTO occurrences (id, chore_id, due, state, created_at) VALUES (?, ?, ?, 'open', ?)",
                    (new_id, chore["id"], new_due.isoformat(), _ts(now)))
                return self._log(conn, now, action, chore["id"], occurrence_id, by, user_id, {
                    "on": on, "new_occurrence_id": new_id, "new_due": new_due.isoformat(),
                    "old": {"due": occ["due"], "snoozed_until": occ["snoozed_until"],
                            "snooze_count": occ["snooze_count"]},
                })
            if action == "snooze":
                n = days if days is not None else (chore["snooze_days"] or 1)
                until = snooze_until(today, due, n)
                conn.execute(
                    "UPDATE occurrences SET snoozed_until = ?, snooze_count = snooze_count + 1 WHERE id = ?",
                    (until.isoformat(), occurrence_id))
                return self._log(conn, now, "snooze", chore["id"], occurrence_id, by, user_id, {
                    "on": on, "days": n, "until": until.isoformat(),
                    "old": {"due": occ["due"], "snoozed_until": occ["snoozed_until"],
                            "snooze_count": occ["snooze_count"]},
                })
            if action == "restart":
                new_due = today + timedelta(days=chore["reset_days"])
                conn.execute(
                    "UPDATE occurrences SET due = ?, snoozed_until = NULL WHERE id = ?",
                    (new_due.isoformat(), occurrence_id))
                return self._log(conn, now, "restart", chore["id"], occurrence_id, by, user_id, {
                    "on": on, "old_due": occ["due"], "new_due": new_due.isoformat(),
                    "snooze_count": occ["snooze_count"],
                    "old": {"due": occ["due"], "snoozed_until": occ["snoozed_until"],
                            "snooze_count": occ["snooze_count"]},
                })
            raise StoreError(ERR_INVALID, "That action is not known.")

    def undo(self, action_id: int, now: datetime, by: str | None, user_id: str | None) -> None:
        """Reverse an action for 120 s, while it is still the newest event for its chore."""
        with self._tx() as conn:
            ev = conn.execute("SELECT * FROM events WHERE id = ?", (action_id,)).fetchone()
            expired = StoreError(ERR_UNDO_EXPIRED, "It is too late to undo that.")
            if ev is None or ev["kind"] not in UNDOABLE:
                raise expired
            if now - datetime.fromisoformat(ev["at"]) > timedelta(seconds=UNDO_SECONDS):
                raise expired
            newest = conn.execute(
                "SELECT MAX(id) FROM events WHERE chore_id = ?", (ev["chore_id"],)).fetchone()[0]
            if newest != ev["id"]:
                raise expired
            data = json.loads(ev["data"])
            old = data["old"]
            if ev["kind"] in ("done", "skip"):
                conn.execute("DELETE FROM occurrences WHERE id = ? AND state = 'open'", (data["new_occurrence_id"],))
                conn.execute(
                    "UPDATE occurrences SET state = 'open', closed_at = NULL, closed_on = NULL, closed_by = NULL, "
                    "closed_user = NULL, done_person = NULL WHERE id = ?", (ev["occurrence_id"],))
            else:  # snooze and restart change the open occurrence in place
                conn.execute(
                    "UPDATE occurrences SET due = ?, snoozed_until = ?, snooze_count = ? WHERE id = ?",
                    (old["due"], old["snoozed_until"], old["snooze_count"], ev["occurrence_id"]))
            data["undone"] = True
            conn.execute("UPDATE events SET data = ? WHERE id = ?", (json.dumps(data), ev["id"]))
            self._log(conn, now, "undo", ev["chore_id"], ev["occurrence_id"], by, user_id, {"of": ev["id"]})

    def move_person(self, from_person: str, to_person: str, now: datetime,
                    by: str | None, user_id: str | None) -> tuple[int, int]:
        """Give one person's chores and credited Dones to another, in one transaction.

        Returns (chores, dones) moved. Archived chores move too, so the history and the streak stay whole. The streak
        is worked out from done_person, so it moves by itself. One `person` event with no chore id, so Undo of a
        chore still finds its own event as the newest one. A second run finds nothing and logs nothing."""
        with self._tx() as conn:
            chores = conn.execute("UPDATE chores SET person = ? WHERE person = ?", (to_person, from_person)).rowcount
            done = conn.execute(
                "UPDATE occurrences SET done_person = ? WHERE done_person = ?", (to_person, from_person)).rowcount
            if chores or done:
                self._log(conn, now, "person", None, None, by, user_id,
                          {"from": from_person, "to": to_person, "chores": chores, "done": done})
            return chores, done

    # ---- writes: chores and categories ---------------------------------------------------

    def save_chore(self, fields: dict, chore_id: str | None, today: date, now: datetime,
                   by: str | None, user_id: str | None, first_due: date | None = None,
                   next_due: date | None = None) -> str:
        """Add a chore (with its first open occurrence at first_due, else today + reset) or edit one.

        first_due is for a new chore only and is already validated; an edit ignores it. next_due is for an
        edit only: it moves the open occurrence's due date and clears its snooze, logged as a restart (never
        counted as done or skipped), so Undo and the history treat it like Restart schedule.

        fields["person"] is written only when it is there, so an edit without it keeps the stored one."""
        with self._tx() as conn:
            if conn.execute(
                "SELECT 1 FROM categories WHERE id = ? AND archived = 0", (fields["category_id"],)
            ).fetchone() is None:
                raise StoreError(ERR_INVALID, "Pick a category from the list.")
            args = (
                fields["category_id"], fields["where_kind"], fields["where_id"], fields["name"],
                fields["description"], fields["reset_days"], fields["show_before_days"],
                fields["snooze_days"], int(fields["fixed_schedule"]),
            )
            if chore_id is None:
                chore_id = _id()
                conn.execute(
                    "INSERT INTO chores (category_id, where_kind, where_id, name, description, reset_days, "
                    "show_before_days, snooze_days, fixed_schedule, id, active, created_at, updated_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)", (*args, chore_id, _ts(now), _ts(now)))
                due = first_due or today + timedelta(days=fields["reset_days"])
                conn.execute(
                    "INSERT INTO occurrences (id, chore_id, due, state, created_at) VALUES (?, ?, ?, 'open', ?)",
                    (_id(), chore_id, due.isoformat(), _ts(now)))
                self._save_person(conn, chore_id, fields)
                self._log(conn, now, "create", chore_id, None, by, user_id, {"after": fields})
                return chore_id
            before = conn.execute("SELECT * FROM chores WHERE id = ? AND active = 1", (chore_id,)).fetchone()
            if before is None:
                raise StoreError(ERR_NOT_FOUND, "That chore is no longer there.")
            conn.execute(
                "UPDATE chores SET category_id = ?, where_kind = ?, where_id = ?, name = ?, description = ?, "
                "reset_days = ?, show_before_days = ?, snooze_days = ?, fixed_schedule = ?, updated_at = ? "
                "WHERE id = ?", (*args, _ts(now), chore_id))
            self._save_person(conn, chore_id, fields)
            self._log(conn, now, "edit", chore_id, None, by, user_id, {"before": _chore_dict(before), "after": fields})
            if next_due is not None:
                occ = conn.execute(
                    "SELECT * FROM occurrences WHERE chore_id = ? AND state = 'open'", (chore_id,)).fetchone()
                if occ is not None and occ["due"] != next_due.isoformat():
                    conn.execute(
                        "UPDATE occurrences SET due = ?, snoozed_until = NULL WHERE id = ?",
                        (next_due.isoformat(), occ["id"]))
                    self._log(conn, now, "restart", chore_id, occ["id"], by, user_id, {
                        "on": today.isoformat(), "old_due": occ["due"], "new_due": next_due.isoformat(),
                        "snooze_count": occ["snooze_count"],
                        "old": {"due": occ["due"], "snoozed_until": occ["snoozed_until"],
                                "snooze_count": occ["snooze_count"]},
                    })
            return chore_id

    @staticmethod
    def _save_person(conn: sqlite3.Connection, chore_id: str, fields: dict) -> None:
        if "person" in fields:
            conn.execute("UPDATE chores SET person = ? WHERE id = ?", (fields["person"], chore_id))

    def save_photo(self, chore_id: str, data: bytes | None, now: datetime,
                   by: str | None, user_id: str | None) -> str | None:
        """Set (or, with None, remove) a chore's photo. Returns the new version id, or None.

        data is already checked. The event never holds the picture."""
        with self._tx() as conn:
            if conn.execute("SELECT 1 FROM chores WHERE id = ? AND active = 1", (chore_id,)).fetchone() is None:
                raise StoreError(ERR_NOT_FOUND, "That chore is no longer there.")
            if data is None:
                if not conn.execute("DELETE FROM photos WHERE chore_id = ?", (chore_id,)).rowcount:
                    return None  # nothing to remove, nothing to log
                ver = None
            else:
                ver = _id()
                conn.execute(
                    "INSERT INTO photos (chore_id, ver, data, updated_at) VALUES (?, ?, ?, ?) "
                    "ON CONFLICT(chore_id) DO UPDATE SET ver = excluded.ver, data = excluded.data, "
                    "updated_at = excluded.updated_at", (chore_id, ver, data, _ts(now)))
            self._log(conn, now, "photo", chore_id, None, by, user_id, {"photo": ver})
            return ver

    def archive_chore(self, chore_id: str, today: date, now: datetime, by: str | None, user_id: str | None) -> None:
        """Retire a chore: its open occurrence closes as replaced and the chore leaves the lists."""
        with self._tx() as conn:
            chore = conn.execute("SELECT * FROM chores WHERE id = ? AND active = 1", (chore_id,)).fetchone()
            if chore is None:
                raise StoreError(ERR_NOT_FOUND, "That chore is no longer there.")
            occ = conn.execute(
                "SELECT id FROM occurrences WHERE chore_id = ? AND state = 'open'", (chore_id,)).fetchone()
            if occ is not None:
                conn.execute(
                    "UPDATE occurrences SET state = 'replaced', closed_at = ?, closed_on = ?, closed_by = ?, "
                    "closed_user = ? WHERE id = ?", (_ts(now), today.isoformat(), by, user_id, occ["id"]))
            conn.execute("UPDATE chores SET active = 0, updated_at = ? WHERE id = ?", (_ts(now), chore_id))
            conn.execute("DELETE FROM photos WHERE chore_id = ?", (chore_id,))  # it can't come back
            self._log(conn, now, "archive", chore_id, occ["id"] if occ else None, by, user_id, {})

    def save_category(self, fields: dict, category_id: str | None, now: datetime,
                      by: str | None, user_id: str | None) -> str:
        """Add or edit a category (at most 20)."""
        with self._tx() as conn:
            if category_id is None:
                count = conn.execute("SELECT COUNT(*) FROM categories WHERE archived = 0").fetchone()[0]
                if count >= CATEGORIES_MAX:
                    raise StoreError(ERR_INVALID, f"There can be at most {CATEGORIES_MAX} categories.")
                sort = fields["sort"]
                if sort is None:
                    sort = conn.execute("SELECT COALESCE(MAX(sort), -1) + 1 FROM categories").fetchone()[0]
                category_id = _id()
                conn.execute(
                    "INSERT INTO categories (id, name, icon, sort) VALUES (?, ?, ?, ?)",
                    (category_id, fields["name"], fields["icon"], sort))
            else:
                row = conn.execute("SELECT * FROM categories WHERE id = ? AND archived = 0", (category_id,)).fetchone()
                if row is None:
                    raise StoreError(ERR_NOT_FOUND, "That category is no longer there.")
                sort = row["sort"] if fields["sort"] is None else fields["sort"]
                conn.execute(
                    "UPDATE categories SET name = ?, icon = ?, sort = ? WHERE id = ?",
                    (fields["name"], fields["icon"], sort, category_id))
            self._log(conn, now, "category", None, None, by, user_id, {"id": category_id, **fields})
            return category_id

    def update_settings(self, changes: dict) -> None:
        """Write summary_enabled, summary_time and summary_targets (only the keys given)."""
        with self._tx() as conn:
            for key, value in changes.items():
                if key == "summary_enabled":
                    stored = "true" if value else "false"
                elif key == "summary_targets":
                    stored = json.dumps(list(value))
                elif key == "summary_time":
                    stored = str(value)
                else:
                    continue
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, stored))
