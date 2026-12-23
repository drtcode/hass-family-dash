#!/usr/bin/env python3
# Family dashboard updater: runs inside Home Assistant (shell_command.family_dash_update).
# A release is dash.js and the HA files (ha-files.json: the two packages, House chores, loader.js and this file).
# It installs one only if both signatures check out against the public key below, and only if it is newer than what's
# installed. Any HA user can trigger it, but all it can ever do is install a newer release signed with the owner's
# passphrase, take back one that is still waiting for its restart, or add TV & Movies or House chores from the signed
# release that is installed. It never restarts Home Assistant.
#   update.py LOADED vX.Y.Z   install. LOADED is the marker Home Assistant loaded (sensor.family_dash_files).
#   update.py LOADED undo     put the files Home Assistant runs back.
#   update.py LOADED status   say what is on disk; changes nothing. The second line says which parts are there and
#                             whether configuration.yaml has the line and secrets.yaml the key names TV & Movies needs.
#                             It reads those two files to answer, never writes them and never prints what is in them.
#   update.py LOADED add-arr | add-chores   put TV & Movies or House chores in place for the first time.
# One argument alone is the command, with LOADED unknown: the shell command from before v0.34.0 stays until a restart.
# install.sh and scripts/package.mjs fill in the two settings lines.
import base64, errno, fcntl, hashlib, json, os, re, shutil, sys, threading, urllib.request

REPO = "__REPO__"
PUBKEY = "__PUBKEY__"
CONFIG = os.environ.get("FAMILY_DASH_CONFIG", "/config")                                      # override: tests only
WWW = os.environ.get("FAMILY_DASH_WWW", os.path.join(CONFIG, "www", "family-dash"))           # override: tests only
STATE = os.environ.get("FAMILY_DASH_STATE", os.path.join(CONFIG, "family_dash", "installed.txt"))  # override: tests only
BASE = os.environ.get("FAMILY_DASH_BASE", f"https://github.com/{REPO}/releases/download")     # override: tests only
DEADLINE = float(os.environ.get("FAMILY_DASH_DEADLINE", "40"))                                # override: tests only

HOME = os.path.join(CONFIG, "family_dash")
STAGE = os.path.join(HOME, "stage")
PREVIOUS = os.path.join(HOME, "previous")   # what Home Assistant runs while an install waits for its restart
# Everything an install can touch, in the order it is put in place: (name, path, read by Home Assistant only at start).
PARTS = [
    ("arr", os.path.join(CONFIG, "packages", "family_dash_arr.yaml"), True),
    ("chores", os.path.join(CONFIG, "custom_components", "house_chores"), True),
    ("updater", os.path.join(CONFIG, "packages", "family_dash_updater.yaml"), True),
    ("loader", os.path.join(WWW, "loader.js"), False),
    ("dash", os.path.join(WWW, "dash.js"), False),
    ("script", os.path.join(HOME, "update.py"), False),
    ("state", STATE, False),
]
PATH = {name: path for name, path, _ in PARTS}
# The only files a release can write: these four, and names like these inside the House chores folder.
SINGLE = {
    "family_dash/update.py": "script",
    "packages/family_dash_arr.yaml": "arr",
    "packages/family_dash_updater.yaml": "updater",
    "www/family-dash/loader.js": "loader",
}
CHORES = "custom_components/house_chores/"
ADDS = {"add-arr": "arr", "add-chores": "chores"}
TITLES = {"arr": "TV & Movies", "chores": "House chores"}
KEYS = ("sonarr_api_key", "radarr_api_key")
# The release files, each with the largest size that is taken.
DASH_FILES = (("dash.js", 10_000_000), ("dash.js.sig", 1_000))
HA_FILES = (("ha-files.json", 2_000_000), ("ha-files.json.sig", 1_000))
NAME = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*")
MARKER = re.compile(r'\n[ \t]*unique_id: family_dash_files\n[ \t]*state: "([0-9a-f]{12})"')


def fail(code, msg):
    print(msg)
    sys.exit(code)


def parse(v):
    m = re.fullmatch(r"v(\d{1,4})\.(\d{1,4})\.(\d{1,4})", v or "")
    return tuple(int(x) for x in m.groups()) if m else None


def installed():
    try:
        with open(STATE) as f:
            v = f.read().strip()
    except OSError:
        v = ""
    return v if parse(v) else "v0.0.0"


def there(part):
    """Is this house's TV & Movies or House chores file in place? (A House chores folder without manifest.json isn't.)"""
    return os.path.isfile(PATH["arr"] if part == "arr" else os.path.join(PATH["chores"], "manifest.json"))


def config_text(name):
    """A file of Home Assistant's, to look for a line in. One that can't be read counts as empty."""
    try:
        with open(os.path.join(CONFIG, name), encoding="utf-8-sig", errors="replace") as f:
            return f.read()
    except OSError:
        return ""


# install.sh's two patterns, with [ \t] for [[:space:]]: \s would match across lines.
def named(text, package):
    return bool(re.search(rf"^[ \t]+{package}:[ \t]*!include[ \t]+packages/{package}\.yaml", text, re.M))


def folder(text):
    return bool(re.search(r"^[ \t]+packages:[ \t]*!include_dir_named[ \t]+packages", text, re.M))


def keys_there():
    text = config_text("secrets.yaml")
    return all(re.search(rf"^{key}:", text, re.M) for key in KEYS)


def parts_line():
    """What the dashboard needs to know before it offers to install a part: yes and no only, never a file's text."""
    cy = config_text("configuration.yaml")
    if folder(cy) or named(cy, "family_dash_arr"):
        line = "yes"
    else:
        line = "no" if named(cy, "family_dash_updater") else "other"
    yn = lambda ok: "yes" if ok else "no"
    return f"parts arr {yn(there('arr'))} chores {yn(there('chores'))} line {line} keys {yn(keys_there())}"


def disk_marker():
    try:
        with open(PATH["updater"], encoding="utf-8") as f:
            m = MARKER.search(f.read().replace("\r\n", "\n"))
    except (OSError, ValueError):
        return None
    return m.group(1) if m else None


# ---------- files and folders: a "value" is a file's bytes, or {relative name: bytes} for a folder ----------

def read(path):
    """A file's or folder's value, None when there is neither. __pycache__ doesn't count."""
    if os.path.isfile(path):
        with open(path, "rb") as f:
            return f.read()
    if not os.path.isdir(path):
        return None
    out = {}
    for top, dirs, names in os.walk(path):
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for n in names:
            with open(os.path.join(top, n), "rb") as f:
                out[os.path.relpath(os.path.join(top, n), path).replace(os.sep, "/")] = f.read()
    return out


def write(path, value):
    if isinstance(value, dict):
        os.makedirs(path, exist_ok=True)
        for rel, data in value.items():
            write(os.path.join(path, rel), data)
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(value)


def move(src, dst):
    """A staged file or folder into place. A file replaces the old one in one step; a folder once the old one is gone."""
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.isdir(src):
        if os.path.isdir(dst):
            shutil.rmtree(dst)
        shutil.move(src, dst)
        return
    try:
        os.replace(src, dst)
    except OSError as e:
        if e.errno != errno.EXDEV:  # www on another disk: copy beside the target, then swap
            raise
        shutil.copyfile(src, dst + ".new")
        os.replace(dst + ".new", dst)


def snapshot(folder):
    """Copies what is on disk now into a folder; returns the names of the parts that were there."""
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    had = []
    for name, path, _ in PARTS:
        value = read(path)
        if value is not None:
            write(os.path.join(folder, name), value)
            had.append(name)
    return had


def restore(folder, had):
    """Puts a snapshot back: what was there returns, what an install added goes. TV & Movies and House chores are never
    added by an install, so one that wasn't there is left alone. Tries every part, then raises the first error."""
    error = None
    for name, path, _ in PARTS:
        try:
            if name not in had:
                if name not in ("arr", "chores") and os.path.isfile(path):
                    os.remove(path)
                continue
            value = read(os.path.join(folder, name))
            if value is None:
                raise OSError(f"{os.path.join(folder, name)} is gone")
            if value != read(path):
                staged = os.path.join(STAGE, "back", name)
                write(staged, value)
                move(staged, path)
        except OSError as e:
            error = error or e
    if error:
        raise error


# ---------- previous/set.json: {version, marker, had, state: "done" | "swapping"} ----------

def read_set():
    try:
        with open(os.path.join(PREVIOUS, "set.json")) as f:
            s = json.load(f)
    except (OSError, ValueError):
        return None
    return s if isinstance(s, dict) and isinstance(s.get("had"), list) else None


def write_set(s, folder=PREVIOUS):
    tmp = os.path.join(folder, "set.json.new")
    with open(tmp, "w") as f:
        json.dump(s, f)
    os.replace(tmp, os.path.join(folder, "set.json"))


def undoable(loaded, s):
    """Only while Home Assistant still runs that set: so it can't bring back a version that isn't running."""
    return bool(s and loaded and s.get("marker") == loaded and disk_marker() != loaded)


def put_back(s):
    write_set({**s, "state": "swapping"})
    try:
        restore(PREVIOUS, s["had"])
    except OSError as e:
        fail(8, f"Couldn't put the old files back: {e}. Run the installer line.")
    write_set({**s, "state": "done"})
    shutil.rmtree(STAGE, ignore_errors=True)


# ---------- the release ----------

def download(version, wanted):
    """These release files, all within DEADLINE seconds (not only each socket read), so Home Assistant's 60 s limit
    on a shell command never cuts a swap."""
    got, failed = {}, []

    def work():
        try:
            for name, limit in wanted:
                with urllib.request.urlopen(f"{BASE}/{version}/{name}", timeout=30) as r:
                    data = r.read(limit + 1)
                if len(data) > limit:
                    failed.append((5, f"Too large: {name}"))
                    return
                got[name] = data
        except Exception as e:  # network, 404
            failed.append((4, f"Download failed: {e}"))

    t = threading.Thread(target=work, daemon=True)
    t.start()
    t.join(DEADLINE)
    if t.is_alive():
        fail(4, f"Download failed: it took longer than {DEADLINE:.0f} seconds.")
    if failed:
        fail(*failed[0])
    return got


def verify(kind, version, data, sig):
    """`kind` keeps the two signatures apart: neither file's can stand in for the other's."""
    msg = f"{kind}\n{version}\n{hashlib.sha256(data).hexdigest()}\n".encode()
    try:
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
        Ed25519PublicKey.from_public_bytes(base64.b64decode(PUBKEY)).verify(base64.b64decode(sig.strip(), validate=True), msg)
    except Exception:
        fail(6, f"Signature check FAILED for {version}. Nothing installed.")


def fill_updater(text):
    """The new updater keeps this one's repository and key, so a release can't change by accident which key is trusted.
    The blanks are built from pieces here, so that filling this file never rewrites its own code."""
    for key, value in (("REPO", REPO), ("PUBKEY", PUBKEY)):
        blank = "__" + key + "__"
        text, n = re.subn(f'^{key} = "{blank}"$', lambda _: f'{key} = "{value}"', text, flags=re.M)
        if n != 1 or blank in text:
            fail(7, "The new update.py can't take this one's settings. Nothing installed.")
    return text


def fill_package(text):
    text = text.replace("__" + "REPO" + "__", REPO)
    if "__" + "REPO" + "__" in text or "__" + "PUBKEY" + "__" in text:
        fail(7, "The new updater package still has a blank. Nothing installed.")
    return text


def unpack(data, version):
    """The signed bundle as {part name: value}, its blanks filled. Anything unexpected ends the run."""
    try:
        doc = json.loads(data)
        made_for, files = doc["version"], doc["files"]
        if not all(isinstance(text, str) for text in files.values()):
            raise ValueError
    except (ValueError, TypeError, KeyError, AttributeError):
        fail(7, "ha-files.json can't be read. Nothing installed.")
    if made_for != version:
        fail(7, f"ha-files.json is for {made_for}, not {version}. Nothing installed.")
    text_of, chores = {}, {}
    for path, text in files.items():
        rel = path[len(CHORES):] if path.startswith(CHORES) else ""
        if path in SINGLE:
            text_of[SINGLE[path]] = text
        elif NAME.fullmatch(rel) and "__pycache__" not in rel.split("/"):
            chores[rel] = text
        else:
            fail(7, f"ha-files.json has a file it may not write: {path!r}. Nothing installed.")
    lacking = [p for p, n in SINGLE.items() if n not in text_of] + [CHORES + n for n in ("__init__.py", "manifest.json") if n not in chores]
    if lacking:
        fail(7, f"ha-files.json lacks {lacking[0]}. Nothing installed.")
    text_of["script"] = fill_updater(text_of["script"])
    text_of["updater"] = fill_package(text_of["updater"])
    try:
        compile(text_of["script"], "update.py", "exec")
        for rel, text in chores.items():
            if rel.endswith(".py"):
                compile(text, rel, "exec")
        out = {name: text.encode() for name, text in text_of.items()}
        out["chores"] = {rel: text.encode() for rel, text in chores.items()}
    except (SyntaxError, ValueError) as e:
        fail(7, f"A Python file in the release doesn't load: {e}. Nothing installed.")
    return out


def install(version, loaded):
    if parse(version) <= parse(installed()):
        fail(3, f"Already on {installed()}; {version} is not newer.")
    got = download(version, DASH_FILES + HA_FILES)
    verify("family-dash", version, got["dash.js"], got["dash.js.sig"])
    verify("family-dash-ha", version, got["ha-files.json"], got["ha-files.json.sig"])
    new = unpack(got["ha-files.json"], version)
    new["dash"] = got["dash.js"]
    new["state"] = f"{version}\n".encode()
    # Parts this house doesn't have are not added: add-arr, add-chores or the installer line does that.
    for part in ADDS.values():
        if not there(part):
            del new[part]

    old = os.path.join(STAGE, "old")
    try:
        changed = [(name, path, restart) for name, path, restart in PARTS if name in new and read(path) != new[name]]
        shutil.rmtree(STAGE, ignore_errors=True)
        for name, _, _ in changed:
            write(os.path.join(STAGE, "new", name), new[name])
        had = snapshot(old)
        s, on_disk = read_set(), disk_marker()
        # An earlier install still waits for its restart: keep its set, which is what Home Assistant runs.
        if not (s and s.get("marker") and s["marker"] != on_disk and loaded in (None, s["marker"])):
            s = {"version": installed(), "marker": on_disk, "had": had}
            shutil.rmtree(PREVIOUS + ".new", ignore_errors=True)
            shutil.copytree(old, PREVIOUS + ".new")
            write_set({**s, "state": "done"}, PREVIOUS + ".new")
            shutil.rmtree(PREVIOUS, ignore_errors=True)
            os.rename(PREVIOUS + ".new", PREVIOUS)
        write_set({**s, "state": "swapping"})
    except OSError as e:
        fail(8, f"Install failed: {e}. Nothing changed.")
    try:
        for name, path, _ in changed:
            move(os.path.join(STAGE, "new", name), path)
    except OSError as e:
        try:
            restore(old, had)
        except OSError:
            fail(8, f"Install failed: {e}, and not every old file came back. Run the installer line.")
        write_set({**s, "state": "done"})
        fail(8, f"Install failed: {e}. The old files are back.")
    write_set({**s, "state": "done"})
    shutil.rmtree(STAGE, ignore_errors=True)

    line = f"Installed {version} (sha256 {hashlib.sha256(got['dash.js']).hexdigest()[:12]}...)."
    if any(restart for _, _, restart in changed):
        print(f"{line} Not running yet: open Home as an admin and hold Hold to restart.\nrestart")
    else:
        print(line)


def add(part, loaded):
    """TV & Movies or House chores for the first time, from the release that is installed, so the dashboard and the part
    match. Writes that one file or folder and nothing else: not installed.txt, not previous/."""
    if undoable(loaded, read_set()):
        fail(11, "Restart Home Assistant first: an update waits for it.")
    if there(part):
        fail(3, f"{TITLES[part]} is already installed.")
    version = installed()
    if version == "v0.0.0":
        fail(13, "No signed release is installed yet. Run the installer line.")
    # Without the line's package in configuration.yaml, Home Assistant may load the file at its next start by itself (a
    # packages folder, or a layout this can't see), and a missing key there stops it from starting. So: the keys first.
    if part == "arr" and not named(config_text("configuration.yaml"), "family_dash_updater") and not keys_there():
        fail(12, f"Add {' and '.join(KEYS)} to secrets.yaml first.")
    got = download(version, HA_FILES)
    verify("family-dash-ha", version, got["ha-files.json"], got["ha-files.json.sig"])
    new = unpack(got["ha-files.json"], version)

    path, staged = PATH[part], os.path.join(STAGE, "new", part)
    existed = os.path.lexists(path)
    try:
        shutil.rmtree(STAGE, ignore_errors=True)
        write(staged, new[part])
        move(staged, path)
    except OSError as e:
        # Only what this run put there: the part wasn't there above, so one that is now is this run's.
        if not existed or there(part):
            shutil.rmtree(path, ignore_errors=True)
            if os.path.isfile(path):
                os.remove(path)
        if os.path.isfile(path + ".new"):  # move()'s copy across disks
            os.remove(path + ".new")
        shutil.rmtree(STAGE, ignore_errors=True)
        fail(8, f"Install failed: {e}. Nothing changed.")
    shutil.rmtree(STAGE, ignore_errors=True)
    print(f"Added {TITLES[part]}.")


def main():
    args = sys.argv[1:]
    loaded, cmd = args if len(args) == 2 else ("", args[0] if len(args) == 1 else "")
    if cmd not in ("undo", "status", *ADDS) and not parse(cmd):
        fail(2, "Usage: update.py [LOADED] vX.Y.Z | undo | status | add-arr | add-chores")
    loaded = loaded if re.fullmatch(r"[0-9a-f]{12}", loaded) else None
    if cmd == "status":
        print(f"installed {installed()} disk {disk_marker() or 'none'} undo {'yes' if undoable(loaded, read_set()) else 'no'}")
        print(parts_line())
        return
    os.makedirs(HOME, exist_ok=True)
    lock = open(os.path.join(HOME, "lock"), "w")  # held until the process ends
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        fail(9, "Another update is running. Try again in a minute.")
    s = read_set()
    died = bool(s and s.get("state") == "swapping")
    if died:  # the last run stopped half way
        put_back(s)
    if cmd in ADDS:
        add(ADDS[cmd], loaded)
    elif cmd != "undo":
        install(cmd, loaded)
    elif died or undoable(loaded, s):
        if not died:
            put_back(s)
        print(f"Taken back: {installed()} is installed again.")
    else:
        fail(10, "Nothing to take back: Home Assistant doesn't run the files from before this version.")


main()
