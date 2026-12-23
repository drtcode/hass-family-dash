#!/usr/bin/env bash
# Family dashboard: install into Home Assistant from GitHub, in one command.
# Run it in HA's "Terminal & SSH" add-on (it needs the add-on's Supervisor access):
#
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- OWNER/REPO PUBKEY COMMIT
#
# PUBKEY is yours (npm run sign -- --pubkey). COMMIT pins the installer files to a commit you trust.
# One run does everything:
#   1. Downloads and checks every file, then installs the updater (update.py, with your public key), its package and
#      loader.js. It adds a panel package with no house settings (pure discovery), unless you already have one.
#   2. Updates TV & Movies and House chores when they're installed.
#   3. Checks the configuration once (a problem puts every file back) and restarts Home Assistant once.
#   4. Asks HA to install the latest release you signed. HA verifies the signatures itself and installs nothing
#      if they don't match. A house that already has dash.js skips this step when that release is older than the line.
#      Later releases come with Hold to update in the dashboard.
# Safe to run again: it never overwrites your panel package (house settings), and it never goes backwards: a line
# older than what's installed changes nothing.
#
# Add TV & Movies (Sonarr, Radarr) or House chores (the chore list in Rooms) the first time with a flag, in any order:
#   ... | bash -s -- --arr --chores OWNER/REPO PUBKEY COMMIT
# --arr adds packages/family_dash_arr.yaml, its configuration.yaml line and placeholder API keys in secrets.yaml if
# they're missing (put your real keys there). --chores downloads the integration's files from COMMIT
# (deploy/chores.files lists them), checks each SHA-256 and replaces custom_components/house_chores/; then add
# House chores in Settings > Devices & services.
set -euo pipefail

ARR=0; CHORES=0; ARR_FLAG=0; CHORES_FLAG=0
while [ $# -gt 0 ]; do
  case "$1" in
    --arr) ARR=1; ARR_FLAG=1; shift ;;
    --chores) CHORES=1; CHORES_FLAG=1; shift ;;
    *) break ;;
  esac
done
USAGE="Usage: install.sh [--arr] [--chores] OWNER/REPO PUBKEY [COMMIT]"
[ $# -le 3 ] || { echo "$USAGE"; exit 2; }
REPO="${1:-}"; PUBKEY="${2:-}"; REF="${3:-main}"
[[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "$USAGE"; exit 2; }
[[ "$PUBKEY" =~ ^[A-Za-z0-9+/]{43}=$ ]] || { echo "PUBKEY doesn't look like a public key (44 characters ending in =)."; exit 2; }
[[ "$REF" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "Bad COMMIT."; exit 2; }

# Overrides exist for testing only.
RAW="${FAMILY_DASH_RAW:-https://raw.githubusercontent.com/$REPO/$REF}"
API="${FAMILY_DASH_API:-https://api.github.com/repos/$REPO}"
SUP="${FAMILY_DASH_SUPERVISOR:-http://supervisor}"
CONFIG="${FAMILY_DASH_CONFIG:-}"
HA="${FAMILY_DASH_HA:-ha}"
PAUSE="${FAMILY_DASH_PAUSE:-5}"
if [ -z "$CONFIG" ]; then
  for d in /homeassistant /config; do [ -f "$d/configuration.yaml" ] && { CONFIG="$d"; break; }; done
fi
[ -n "$CONFIG" ] || { echo "Can't find Home Assistant's configuration.yaml. Run this in the Terminal & SSH add-on."; exit 2; }
[ -n "${SUPERVISOR_TOKEN:-}" ] || { echo "No Supervisor access (SUPERVISOR_TOKEN). Run this in the Terminal & SSH add-on."; exit 2; }
# The add-on's `ha` command talks to the Supervisor, which the add-on is allowed to use.
command -v "$HA" >/dev/null || { echo "The 'ha' command isn't available. Run this in the Terminal & SSH add-on."; exit 2; }

say() { printf '\n==> %s\n' "$*"; }
fetch() { curl -fsSL --retry 2 "$@"; }
sum() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
# older vA vB: is A an older version than B?
older() {
  local a b i
  IFS=. read -ra a <<< "${1#v}"; IFS=. read -ra b <<< "${2#v}"
  for i in 0 1 2; do
    if ((10#${a[i]} < 10#${b[i]})); then return 0; fi
    if ((10#${a[i]} > 10#${b[i]})); then return 1; fi
  done
  return 1
}

CY="$CONFIG/configuration.yaml"; SEC="$CONFIG/secrets.yaml"
ARR_PKG="$CONFIG/packages/family_dash_arr.yaml"
PANEL="$CONFIG/packages/family_dash.yaml"
UPD_PKG="$CONFIG/packages/family_dash_updater.yaml"
SCRIPT="$CONFIG/family_dash/update.py"
LOADER="$CONFIG/www/family-dash/loader.js"
PRE="custom_components/house_chores/"
DEST="$CONFIG/custom_components/house_chores"; STAGE="$CONFIG/custom_components/.house_chores.new"; OLD="$CONFIG/custom_components/.house_chores.old"
# Parts that are installed are updated with everything else.
[ -f "$ARR_PKG" ] && ARR=1
[ -f "$DEST/manifest.json" ] && CHORES=1

tmp="$(mktemp -d)"
FILES=(); PLACING=0; HAD_CHORES=0; CHORES_MOVED=0
# Every file this run writes is saved first; `undo` puts them all back.
save() {
  FILES+=("$1")
  if [ -f "$1" ]; then cp "$1" "$tmp/back/${#FILES[@]}"; fi
}
undo() {
  local i=0 f
  for f in "${FILES[@]}"; do
    i=$((i + 1))
    if [ -f "$tmp/back/$i" ]; then cp "$tmp/back/$i" "$f"; else rm -f "$f"; fi
  done
  rm -rf "$STAGE"
  if [ "$CHORES_MOVED" = 1 ]; then
    rm -rf "$DEST"
    if [ "$HAD_CHORES" = 1 ]; then mv "$OLD" "$DEST"; fi
  fi
}
finish() {
  local code=$?
  set +e  # put back as much as can be
  if [ "$PLACING" = 1 ]; then undo; fi
  rm -rf "$tmp"
  exit "$code"
}
trap finish EXIT
mkdir -p "$tmp/back" "$tmp/new"

# Never backwards: a line saved from an older release changes nothing.
fetch -o "$tmp/package.json" "$RAW/package.json" || { echo "Couldn't download from $REPO at this commit. Nothing was changed."; exit 4; }
NEW="v$(grep -o '"version": *"[^"]*"' "$tmp/package.json" | head -1 | sed 's/.*"\([^"]*\)"$/\1/')"
[[ "$NEW" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "No version in package.json at this commit. Nothing was changed."; exit 4; }
HAVE="$(tr -d '[:space:]' 2>/dev/null < "$CONFIG/family_dash/installed.txt" || true)"
if [[ "$HAVE" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] && older "$NEW" "$HAVE"; then
  echo "This line is from $NEW and you have $HAVE. Copy the line again from Settings → Updates."
  exit 3
fi

say "Latest signed release of $REPO"
releases="$(fetch -H 'Accept: application/vnd.github+json' "$API/releases?per_page=30")" || releases=""
# One line per field, in GitHub's order: tag_name, name, draft, prerelease, then the assets' names. Text inside a release's notes can't
# match: its quotes are escaped. No jq or Python: the add-on may have neither.
fields="$(printf '%s' "$releases" | grep -oE '"(tag_name|name)": *"[^"]*"|"(draft|prerelease)": *(true|false)' || true)"
# NEWEST is the highest version listed, TAG the highest with both signatures; a draft or a pre-release is neither.
TAG=""; NEWEST=""; one=""; drop=0; dsig=0; hsig=0
settle() {
  if [ "$drop" = 0 ] && [[ "$one" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    if [ -z "$NEWEST" ] || older "$NEWEST" "$one"; then NEWEST="$one"; fi
    if [ "$dsig$hsig" = 11 ] && { [ -z "$TAG" ] || older "$TAG" "$one"; }; then TAG="$one"; fi
  fi
}
while IFS= read -r field; do
  value="${field%\"}"; value="${value##*\"}"
  case "$field" in
    '"tag_name"'*) settle; one="$value"; drop=0; dsig=0; hsig=0 ;;
    '"draft"'*true | '"prerelease"'*true) drop=1 ;;
    '"name"'*) case "$value" in dash.js.sig) dsig=1 ;; ha-files.json.sig) hsig=1 ;; esac ;;
  esac
done <<< "$fields"
settle
NOREL=""
if [ -z "$NEWEST" ]; then
  NOREL="No release found. Push a version tag first (DEPLOY.md)."
elif [ -z "$TAG" ]; then
  NOREL="$NEWEST isn't signed yet: run  npm run sign -- $NEWEST  on your computer, then run this again."
elif [ -f "$CONFIG/www/family-dash/dash.js" ] && older "$TAG" "$NEW"; then
  # A house with a dashboard never goes backwards: the updater would swap this line's files for the older release's.
  NOREL="$TAG is the latest signed release, and this line is from $NEW."
elif older "$TAG" "$NEWEST"; then
  echo "$NEWEST isn't signed yet: using $TAG, the latest signed release."
else
  echo "$TAG"
fi
# A new house needs a release to show anything. With dash.js already there, only the release step is left out.
if [ -n "$NOREL" ] && [ ! -f "$CONFIG/www/family-dash/dash.js" ]; then echo "$NOREL"; exit 3; fi

say "Downloading and checking the files"
for f in update.py family_dash_updater.yaml loader.js; do
  fetch -o "$tmp/$f" "$RAW/deploy/$f" || { echo "Couldn't download deploy/$f. Nothing was changed."; exit 4; }
done
sed -e "s|^REPO = \"__REPO__\"\$|REPO = \"$REPO\"|" -e "s|^PUBKEY = \"__PUBKEY__\"\$|PUBKEY = \"$PUBKEY\"|" "$tmp/update.py" > "$tmp/new/update.py"
grep -qxF "REPO = \"$REPO\"" "$tmp/new/update.py" && grep -qxF "PUBKEY = \"$PUBKEY\"" "$tmp/new/update.py" || { echo "Couldn't write update.py. Nothing was changed."; exit 4; }
sed -e "s|__REPO__|$REPO|g" "$tmp/family_dash_updater.yaml" > "$tmp/new/updater.yaml"
grep -q '^shell_command:' "$tmp/new/updater.yaml" || { echo "Couldn't download the updater package. Nothing was changed."; exit 4; }
if [ "$ARR" = 1 ]; then
  fetch -o "$tmp/new/arr.yaml" "$RAW/deploy/family_dash_arr.yaml" && grep -q '^rest_command:' "$tmp/new/arr.yaml" || { echo "Couldn't download the TV & Movies package. Nothing was changed."; exit 4; }
fi
if [ "$CHORES" = 1 ]; then
  mkdir -p "$tmp/new/chores"
  fetch -o "$tmp/chores.files" "$RAW/deploy/chores.files" || { echo "Couldn't download the list of files (deploy/chores.files). Nothing was changed."; exit 4; }
  n=0
  while read -r want path || [ -n "${want:-}" ]; do
    [ -n "$want" ] || continue
    # The list comes from the repo: still refuse anything that isn't a plain relative path inside the integration's folder.
    [[ "$want" =~ ^[0-9a-f]{64}$ ]] || { echo "Bad line in deploy/chores.files."; exit 4; }
    [[ "$path" == "$PRE"* ]] || { echo "Bad file name in deploy/chores.files: $path"; exit 4; }
    rel="${path#"$PRE"}"
    [[ "$rel" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$ ]] && [[ "/$rel/" != *"/../"* ]] || { echo "Bad file name in deploy/chores.files: $path"; exit 4; }
    mkdir -p "$tmp/new/chores/$(dirname "$rel")"
    fetch -o "$tmp/new/chores/$rel" "$RAW/$path" || { echo "Couldn't download $path. Nothing was changed."; exit 4; }
    [ "$(sum "$tmp/new/chores/$rel")" = "$want" ] || { echo "$path doesn't match its checksum (a broken download?). Nothing was changed."; exit 4; }
    n=$((n + 1))
  done < "$tmp/chores.files"
  [ -f "$tmp/new/chores/__init__.py" ] && [ -f "$tmp/new/chores/manifest.json" ] || { echo "The file list is missing __init__.py or manifest.json. Nothing was changed."; exit 4; }
fi

# An older hand-copied family_dash.yaml may still define the updater, which would now be defined twice.
if grep -q 'family_dash_update' "$PANEL" 2>/dev/null; then
  echo "Your packages/family_dash.yaml still contains the updater (from an older bundle)."
  echo "Remove its 'sensor:' and 'shell_command:' sections (they now live in family_dash_updater.yaml), then run this again."
  exit 5
fi

# Either form works: the files listed by name (recommended), or the whole packages folder.
named() { grep -Eq "^[[:space:]]+$1:[[:space:]]*!include[[:space:]]+packages/$1\.yaml" "$CY"; }
folder() { grep -Eq '^[[:space:]]+packages:[[:space:]]*!include_dir_named[[:space:]]+packages' "$CY"; }
LOADS=0
if folder || { named family_dash && named family_dash_updater; }; then LOADS=1; fi

say "Installing into $CONFIG"
mkdir -p "$CONFIG/www/family-dash" "$CONFIG/family_dash" "$CONFIG/packages"
save "$SCRIPT"; save "$UPD_PKG"; save "$LOADER"; save "$PANEL"
if [ "$LOADS" = 1 ]; then PLACING=1; fi
cp "$tmp/new/update.py" "$SCRIPT"
cp "$tmp/new/updater.yaml" "$UPD_PKG"
cp "$tmp/loader.js" "$LOADER"
if [ ! -f "$PANEL" ]; then
  cat > "$PANEL" <<'YAML'
# Family dashboard panel. No house settings yet: everything is discovered from Home Assistant.
# Replace this file with the one `npm run package` makes from your house.config.json.
panel_custom:
  - name: family-dash-panel
    sidebar_title: Home
    sidebar_icon: mdi:home-heart
    url_path: family
    module_url: /local/family-dash/loader.js
    require_admin: false
    config: {}
YAML
  echo "Added packages/family_dash.yaml (no house settings yet)."
else
  echo "Kept your packages/family_dash.yaml."
fi

if [ "$LOADS" = 0 ]; then
  # The updater's files stay (the lines below name them); TV & Movies and House chores are left for the next run.
  cat <<'MSG'

One manual step: configuration.yaml doesn't load the dashboard's packages yet. Add this at the end
(or merge it into an existing `homeassistant:` block), then run this installer again:

homeassistant:
  packages:
    family_dash: !include packages/family_dash.yaml
    family_dash_updater: !include packages/family_dash_updater.yaml
MSG
  if [ "$ARR" = 1 ] && ! named family_dash_arr; then echo "    family_dash_arr: !include packages/family_dash_arr.yaml"; fi
  exit 5
fi

added=""
if [ "$ARR" = 1 ]; then
  echo "TV & Movies: packages/family_dash_arr.yaml"
  save "$ARR_PKG"; save "$CY"; save "$SEC"
  cp "$tmp/new/arr.yaml" "$ARR_PKG"
  if ! folder && ! named family_dash_arr; then
    # Same indentation as the updater's line, right after it.
    sed -i -E 's#^([[:space:]]+)family_dash_updater:([[:space:]]*!include[[:space:]]+packages/family_dash_updater\.yaml.*)$#&\n\1family_dash_arr: !include packages/family_dash_arr.yaml#' "$CY"
    named family_dash_arr || { echo "Couldn't add the line to configuration.yaml. Nothing was changed."; exit 5; }
    echo "Added family_dash_arr to configuration.yaml."
  fi
  for k in sonarr_api_key radarr_api_key; do
    if ! grep -Eq "^$k:" "$SEC" 2>/dev/null; then
      printf '\n# Family dashboard (TV & Movies): replace with the key from the app (Settings → General → API Key).\n%s: "paste-your-key-here"\n' "$k" >> "$SEC"
      added="$added $k"
    fi
  done
fi

if [ "$CHORES" = 1 ]; then
  echo "House chores: $n files into custom_components/house_chores"
  mkdir -p "$CONFIG/custom_components"
  rm -rf "$STAGE" "$OLD"
  cp -R "$tmp/new/chores" "$STAGE"
  if [ -e "$DEST" ]; then HAD_CHORES=1; mv "$DEST" "$OLD"; fi
  CHORES_MOVED=1
  mv "$STAGE" "$DEST"
fi

say "Checking the configuration"
"$HA" core check || { echo "Home Assistant reports a configuration problem (shown above). Every file is back as it was. Fix it, then run this again."; exit 6; }
PLACING=0
# The updater's saved set is from before these files.
rm -rf "$OLD" "$CONFIG/family_dash/previous" "$CONFIG/family_dash/stage"

say "Restarting Home Assistant (about a minute)"
"$HA" core restart || { echo "The restart didn't complete. Check Settings → System → Logs."; exit 7; }

notes() {
  if [ -n "$added" ]; then echo "Put your real API keys in secrets.yaml (placeholders added for:$added), then restart HA once more."; fi
  if [ "$ARR_FLAG" = 1 ]; then echo "TV & Movies: signed in as an admin, Home → Settings → Movies & TV → enter the Sonarr/Radarr addresses → Save → Test."; fi
  if [ "$CHORES_FLAG" = 1 ]; then echo "House chores: add House chores in Settings > Devices & services."; fi
}

if [ -n "$NOREL" ]; then
  say "Done. The release step was skipped: $NOREL"
  notes
  exit 0
fi

api() { curl -sS -H "Authorization: Bearer $SUPERVISOR_TOKEN" -H 'Content-Type: application/json' "$@"; }
# Calls the updater; the answer in $res is empty when this add-on may not call Home Assistant.
updater() { res="$(api -X POST "$SUP/core/api/services/shell_command/family_dash_update?return_response" -d "{\"version\":\"$1\"}" 2>/dev/null || true)"
  case "$res" in *'"returncode"'*) ;; *) res="" ;; esac
  out="$(printf '%s' "$res" | grep -o '"stdout": *"[^"]*"' | sed 's/^"stdout": *"//; s/"$//' || true)"; }
returned() { printf '%s' "$res" | grep -q "\"returncode\": *$1[^0-9]"; }

say "Installing $TAG (HA checks your signature)"
code=""
for _ in $(seq 1 24); do  # Home Assistant can take a little while to accept calls after a restart
  code="$(api -o /dev/null -w '%{http_code}' "$SUP/core/api/" 2>/dev/null || true)"
  [ "$code" = 200 ] || [ "$code" = 401 ] || [ "$code" = 403 ] && break
  sleep "$PAUSE"
done
res=""; out=""
if [ "$code" = 200 ]; then
  # The updater needs the marker Home Assistant loaded. It is this run's own once Home Assistant has fully started: until then
  # the sensor is missing, unknown or still shows the one from before.
  mark="$(sed -n 's/^ *state: "\([0-9a-f]*\)".*/\1/p' "$tmp/new/updater.yaml")"
  for _ in $(seq 1 24); do
    state="$(api "$SUP/core/api/states/sensor.family_dash_files" 2>/dev/null || true)"
    case "$state" in *"\"state\":\"$mark\""* | *"\"state\": \"$mark\""*) break ;; *) sleep "$PAUSE" ;; esac
  done
  updater "$TAG"
fi
if [ -z "$res" ]; then
  cat <<MSG

Last step, in Home Assistant (this add-on can't run it for you):
  Developer tools → Actions → switch to YAML mode, paste, then Perform action:

action: shell_command.family_dash_update
data:
  version: $TAG

The response should say "Installed $TAG". Then open Home in the sidebar.
If the response says restart, open Home as an admin and hold Hold to restart.
MSG
  notes
  exit 0
fi
line="${out%%\\n*}"
if returned 0; then
  # This run restarts by itself: the line that asks for Hold to restart is for the dashboard.
  echo "${line%% Not running yet*}"
  # A release other than this line's version can bring other packages or House chores than the ones just installed.
  if [[ "$out" == *'\nrestart' ]]; then
    say "Checking the configuration with $TAG's files"
    if "$HA" core check; then
      say "Restarting Home Assistant (about a minute)"
      "$HA" core restart || { echo "The restart didn't complete. Check Settings → System → Logs."; exit 7; }
    else
      updater undo
      if [ -n "$res" ] && returned 0; then echo "$TAG was taken back: Home Assistant found a problem in its configuration (shown above)."
      else echo "Home Assistant found a problem in its configuration (shown above), and $TAG couldn't be taken back. Don't restart; check Settings → System → Logs."; fi
      exit 6
    fi
  fi
  say "Done. Open Home in the sidebar."
elif returned 3; then
  # Exit 3: the updater says TAG is not newer than installed.txt ("Already on vX.Y.Z; …").
  echo "$line"
  have=""; already='^Already on (v[0-9]+\.[0-9]+\.[0-9]+);'
  if [[ "$line" =~ $already ]]; then have="${BASH_REMATCH[1]}"; fi
  if [ ! -f "$CONFIG/www/family-dash/dash.js" ]; then
    echo "installed.txt says ${have:-$TAG}, but the dashboard file is missing. Delete family_dash/installed.txt, then run this line again."
    exit 9
  elif [ -n "$have" ] && [ "$have" != "$TAG" ]; then
    say "Done. $have is installed, which is newer than $TAG."
  else
    say "Done. $TAG was already installed."
  fi
else
  if [ -n "$line" ]; then echo "$line"; else echo "$res"; fi
  echo "Not installed: see the message above."; exit 9
fi
notes
