"""Names and limits shared by every file of the House chores integration.

The dash (src/chores-types.ts, src/chores-api.ts) uses the same websocket type names and the
same limits, so change them in both places.
"""

DOMAIN = "house_chores"

# Websocket command types (all need a signed-in user; settings/update and person/move need an admin).
WS_LIST = f"{DOMAIN}/list"
WS_SUBSCRIBE = f"{DOMAIN}/subscribe"
WS_HISTORY = f"{DOMAIN}/history"
WS_REPORT = f"{DOMAIN}/report"
WS_ACT = f"{DOMAIN}/act"
WS_UNDO = f"{DOMAIN}/undo"
WS_CHORE_SAVE = f"{DOMAIN}/chore/save"
WS_CHORE_ARCHIVE = f"{DOMAIN}/chore/archive"
WS_CATEGORY_SAVE = f"{DOMAIN}/category/save"
WS_SETTINGS_UPDATE = f"{DOMAIN}/settings/update"
WS_PHOTO = f"{DOMAIN}/photo"
WS_PHOTO_SAVE = f"{DOMAIN}/photo/save"
WS_PERSON_MOVE = f"{DOMAIN}/person/move"

# Error codes for connection.send_error.
ERR_NOT_FOUND = "not_found"
ERR_INVALID = "invalid"
ERR_UNDO_EXPIRED = "undo_expired"
ERR_NOT_OPEN = "not_open"
ERR_STORAGE = "storage"

# Services (for automations and voice).
SERVICE_COMPLETE = "complete"
SERVICE_SKIP = "skip"
SERVICE_SNOOZE = "snooze"
SERVICE_RESTART = "restart_schedule"
SERVICE_ADD_CHORE = "add_chore"

# Fired on the bus after every change; the payload is only {"rev": n}.
EVENT_UPDATED = "house_chores_updated"

# Actions the act command accepts.
ACTIONS = ("done", "skip", "snooze", "restart")

# Limits (section 4.5 of the plan; the dash checks the same ones in chores.ts formError).
NAME_MIN, NAME_MAX = 1, 100
DESCRIPTION_MAX = 500
RESET_MIN, RESET_MAX = 1, 3650
SNOOZE_DEFAULT_MAX = 365
SNOOZE_MIN, SNOOZE_MAX = 1, 365
BY_MAX = 60
CATEGORY_NAME_MIN, CATEGORY_NAME_MAX = 1, 40
CATEGORIES_MAX = 20
HISTORY_LIMIT_MAX = 2000
REPORT_DAYS = (30, 90, 365)

# A person key is a person entity id, or name:<name> for someone listed by name only. The same
# rule as isPersonKey in the dash's settings.ts. The integration can't know name-only people.
PERSON_KEY = r"person\.[a-z0-9_]{1,100}|name:[a-z0-9-]{1,40}"

# A chore photo: a JPEG of at most this many bytes (the dash sends 300 KB or less).
PHOTO_MAX = 400 * 1024

# Undo works for this many seconds after an action, while it is still the newest event for the chore.
UNDO_SECONDS = 120

# Snapshot debounce, in seconds.
PUSH_DEBOUNCE = 0.25

# Category icon keys the dash can draw (section 6.6 of the plan).
ICON_KEYS = (
    "broom", "wrench", "tree", "spray", "trash", "paw", "car", "tools", "water", "other",
)

# Seed data on first run.
SEED_CATEGORIES = (("Cleaning", "broom"), ("Maintenance", "wrench"), ("Yard", "tree"))
DEFAULT_SUMMARY_TIME = "08:00"

# Config entry options.
CONF_SUMMARY_TARGETS = "summary_targets"
CONF_SUMMARY_TIME = "summary_time"

DB_FILE = "house_chores.db"
