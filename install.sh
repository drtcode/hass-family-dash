#!/usr/bin/env bash
# Family dashboard: install into Home Assistant from GitHub, in one command.
# Run it in HA's "Terminal & SSH" add-on (it needs the add-on's Supervisor access):
#
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- OWNER/REPO PUBKEY COMMIT
#
# PUBKEY is yours (npm run sign -- --pubkey). COMMIT pins the installer files to a commit you trust.
# What it does:
#   1. Installs the updater (update.py, with your public key) and its package, plus loader.js.
#   2. Adds a panel package with no house settings (pure discovery), unless you already have one.
#   3. Checks the config and restarts Home Assistant.
#   4. Asks HA to install the newest release you signed. HA verifies the signature itself and
#      installs nothing if it doesn't match.
# Safe to run again: it never overwrites your panel package (house settings), and it never downgrades.
set -euo pipefail

REPO="${1:-}"; PUBKEY="${2:-}"; REF="${3:-main}"
[[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "Usage: install.sh OWNER/REPO PUBKEY [COMMIT]"; exit 2; }
[[ "$PUBKEY" =~ ^[A-Za-z0-9+/]{43}=$ ]] || { echo "PUBKEY doesn't look like a public key (44 characters ending in =)."; exit 2; }
[[ "$REF" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "Bad COMMIT."; exit 2; }

# Overrides exist for testing only.
RAW="${FAMILY_DASH_RAW:-https://raw.githubusercontent.com/$REPO/$REF}"
API="${FAMILY_DASH_API:-https://api.github.com/repos/$REPO}"
SUP="${FAMILY_DASH_SUPERVISOR:-http://supervisor}"
CONFIG="${FAMILY_DASH_CONFIG:-}"
if [ -z "$CONFIG" ]; then
  for d in /homeassistant /config; do [ -f "$d/configuration.yaml" ] && { CONFIG="$d"; break; }; done
fi
[ -n "$CONFIG" ] || { echo "Can't find Home Assistant's configuration.yaml. Run this in the Terminal & SSH add-on."; exit 2; }
[ -n "${SUPERVISOR_TOKEN:-}" ] || { echo "No Supervisor access (SUPERVISOR_TOKEN). Run this in the Terminal & SSH add-on."; exit 2; }

say() { printf '\n==> %s\n' "$*"; }
fetch() { curl -fsSL --retry 2 "$@"; }

say "Newest signed release of $REPO"
latest="$(fetch -H 'Accept: application/vnd.github+json' "$API/releases/latest")" || { echo "No release found. Push a version tag first (DEPLOY.md)."; exit 3; }
TAG="$(printf '%s' "$latest" | grep -o '"tag_name": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/')"
[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Latest release has no usable version tag."; exit 3; }
printf '%s' "$latest" | grep -q '"name": *"dash.js.sig"' || { echo "$TAG isn't signed yet: run  npm run sign -- $TAG  on your computer, then run this again."; exit 3; }
echo "$TAG"

say "Installing the updater and loader into $CONFIG"
mkdir -p "$CONFIG/www/family-dash" "$CONFIG/family_dash" "$CONFIG/packages"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fetch -o "$tmp/update.py" "$RAW/deploy/update.py"
fetch -o "$tmp/updater.yaml" "$RAW/deploy/family_dash_updater.yaml"
fetch -o "$tmp/loader.js" "$RAW/deploy/loader.js"
sed -e "s|__REPO__|$REPO|" -e "s|__PUBKEY__|$PUBKEY|" "$tmp/update.py" > "$CONFIG/family_dash/update.py"
sed -e "s|__REPO__|$REPO|" "$tmp/updater.yaml" > "$CONFIG/packages/family_dash_updater.yaml"
cp "$tmp/loader.js" "$CONFIG/www/family-dash/loader.js"
grep -q "PUBKEY = \"$PUBKEY\"" "$CONFIG/family_dash/update.py" || { echo "Couldn't write update.py."; exit 4; }

if [ ! -f "$CONFIG/packages/family_dash.yaml" ]; then
  cat > "$CONFIG/packages/family_dash.yaml" <<'YAML'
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

# Either form works: both files listed by name (recommended), or the whole packages folder.
named() { grep -Eq "^[[:space:]]+$1:[[:space:]]*!include[[:space:]]+packages/$1\.yaml" "$CONFIG/configuration.yaml"; }
folder() { grep -Eq '^[[:space:]]+packages:[[:space:]]*!include_dir_named[[:space:]]+packages' "$CONFIG/configuration.yaml"; }
if ! { folder || { named family_dash && named family_dash_updater; }; }; then
  cat <<'MSG'

One manual step: configuration.yaml doesn't load the dashboard's packages yet. Add this at the end
(or merge it into an existing `homeassistant:` block), then run this installer again:

homeassistant:
  packages:
    family_dash: !include packages/family_dash.yaml
    family_dash_updater: !include packages/family_dash_updater.yaml
MSG
  exit 5
fi

# An older hand-copied family_dash.yaml may still define the updater, which would now be defined twice.
if grep -q 'family_dash_update' "$CONFIG/packages/family_dash.yaml"; then
  echo "Your packages/family_dash.yaml still contains the updater (from an older bundle)."
  echo "Remove its 'sensor:' and 'shell_command:' sections (they now live in family_dash_updater.yaml), then run this again."
  exit 5
fi

# The add-on's `ha` command talks to the Supervisor, which the add-on is allowed to use.
# (Calling Home Assistant's own API needs extra permission most add-ons don't have.)
HA="${FAMILY_DASH_HA:-ha}"
command -v "$HA" >/dev/null || { echo "The 'ha' command isn't available. Run this in the Terminal & SSH add-on."; exit 2; }

say "Checking the configuration"
"$HA" core check || { echo "Home Assistant reports a configuration problem (shown above). Fix it, then run this again."; exit 6; }

say "Restarting Home Assistant (about a minute)"
"$HA" core restart || { echo "The restart didn't complete. Check Settings → System → Logs."; exit 7; }

api() { curl -sS -H "Authorization: Bearer $SUPERVISOR_TOKEN" -H 'Content-Type: application/json' "$@"; }

say "Installing $TAG (HA checks your signature)"
for _ in $(seq 1 24); do  # Home Assistant can take a little while to accept calls after a restart
  code="$(api -o /dev/null -w '%{http_code}' "$SUP/core/api/" 2>/dev/null || true)"
  [ "$code" = 200 ] || [ "$code" = 401 ] || [ "$code" = 403 ] && break
  sleep 5
done
res=""
[ "$code" = 200 ] && res="$(api -X POST "$SUP/core/api/services/shell_command/family_dash_update?return_response" -d "{\"version\":\"$TAG\"}" || true)"
if [ -z "$res" ]; then
  cat <<MSG

Last step, in Home Assistant (this add-on can't run it for you):
  Developer tools → Actions → switch to YAML mode, paste, then Perform action:

action: shell_command.family_dash_update
data:
  version: $TAG

The response should say "Installed $TAG". Then open Home in the sidebar.
MSG
  exit 0
fi
out="$(printf '%s' "$res" | grep -o '"stdout": *"[^"]*"' | sed 's/^"stdout": *"//; s/"$//')"
echo "$out"
if printf '%s' "$res" | grep -q '"returncode": *0'; then
  say "Done. Open Home in the sidebar."
elif printf '%s' "$res" | grep -q '"returncode": *3'; then
  say "Done. $TAG was already installed."
else
  [ -n "$out" ] || echo "$res"
  echo "Not installed: see the message above."; exit 9
fi
