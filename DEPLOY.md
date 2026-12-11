# Deploying the family dashboard

The dashboard is one file, `dash.js`, plus a tiny `loader.js`. Home Assistant serves them from
`/config/www/family-dash/` (the `/local/family-dash/` URL). The house settings live in a Home
Assistant package, not in the bundle, because anything under `/local/` can be fetched without
logging in. `dash.js` holds no entity ids or names.

## Install from GitHub (one command)

You need: HA's **Terminal & SSH** add-on, your public key (`npm run sign -- --pubkey`), and at least one signed
release (see Signed updates below). In the add-on's terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- OWNER/REPO PUBKEY COMMIT
```

`COMMIT` pins the installer files to a commit you've checked. The installer:
1. Puts `update.py` (holding your public key), its package and `loader.js` in place.
2. Adds a panel package with no house settings, unless you already have one.
3. Checks the config and restarts HA.
4. Asks HA to install your newest signed release. HA checks the signature itself.

Running it again is safe. Afterwards, copy your own `family_dash.yaml` (from `npm run package`) over the empty
one and restart, then updates come from the dashboard.

## Manual install (Samba or SSH add-on)

1. `npm run build && npm run package`
2. Copy `dist/dash.js` and `dist/loader.js` to `/config/www/family-dash/`.
3. Copy `deploy/family_dash.yaml` to `/config/packages/family_dash.yaml`.
4. If `configuration.yaml` doesn't load them yet, add (this loads only the dashboard's two files):
   ```yaml
   homeassistant:
     packages:
       family_dash: !include packages/family_dash.yaml
       family_dash_updater: !include packages/family_dash_updater.yaml
   ```
5. Developer tools → YAML → **Check configuration**, then restart Home Assistant once.
6. **Home** appears in the sidebar, at `/family`.

## Updating

- **The app (`dash.js`):** replace the file. `loader.js` refetches it at most every 10 minutes, so
  screens pick it up within 10 minutes. No YAML edit, no restart.
- **New devices** need nothing. The panel discovers lights, switches, thermostats, cameras, media, locks,
  leak sensors, calendars and people from Home Assistant's own areas and floors. Give a device a room in HA and
  it shows up in Rooms.
- **House settings** (`house.config.json`: renames, hidden things, the pinned lights and scenes, the family):
  `npm run package`, copy `family_dash.yaml` over, then restart Home Assistant. `panel_custom` is read at
  startup.

## Signed updates from the dashboard

Releases are signed with a key that comes from **a passphrase only you know**. The same passphrase always
gives the same key, so nothing needs storing or backing up. HA holds only the public half, which can check a
signature but never make one.

**One-time setup**
1. On your computer: `npm run sign -- --pubkey`, then type the passphrase twice. Use 6+ random words.
2. Put the printed key and the repo in `deploy/updater.json`:
   ```json
   { "repo": "owner/name", "pubkey": "<the printed key>" }
   ```
3. `npm run build && npm run package`, then copy:
   - `dist/family_dash_update.py` → `/config/family_dash/update.py` (not under `www`)
   - `dist/family_dash_updater.yaml` and `deploy/family_dash.yaml` → `/config/packages/`
   - then restart HA once.

**Each release**
1. `git tag v0.3.0 && git push origin v0.3.0`. GitHub builds and tests it, then publishes the release.
2. On your computer: `npm run sign -- v0.3.0`, then type the passphrase. This downloads the release, checks the
   passphrase matches your public key, signs, and uploads `dash.js.sig` (needs the `gh` CLI).
3. Within 6 hours, admins see **Update v0.3.0 ready** on the dashboard and hold to install. The tablet and
   other non-admin users never see it.

**What HA checks** (`update.py`)
- The version format.
- It must be newer than what's installed (no downgrades).
- The signature must cover this exact version and file.

If any check fails, nothing changes and the dashboard shows why. Any HA user could trigger the action
through the API, but all it can ever install is a newer release you signed.

**Lost the public key?** Run `npm run sign -- --pubkey` again with the same passphrase.
**Passphrase leaked?** Pick a new one, put the new public key in `updater.json`, then re-package and restart.
The GitHub repo must be public, or the sensor and downloads need a token.

## The wall tablet (Windows)

The tablet runs Windows, so the setup uses Microsoft Edge's kiosk mode.

1. **HA user.** Use a non-admin user named exactly as in `kidSafeUsers` (`Kiosk`). That user gets the
   kid-safe profile and the night clock. Sign in once in Edge and tick **Keep me logged in**.
2. **Start URL.** Use the **local** address, e.g. `http://homeassistant.local:8123/family` or the HA box's IP.
   That way the tablet keeps working when the internet or Cloudflare is down.
3. **Kiosk shortcut.** Create a shortcut, put it in `shell:startup` so it opens at login, and give it this target:
   ```
   "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk http://homeassistant.local:8123/family --edge-kiosk-type=fullscreen --no-first-run --overscroll-history-navigation=0 --disable-pinch
   ```
   - `--kiosk … fullscreen`: no address bar or tabs.
   - `--overscroll-history-navigation=0`: a swipe can't go "back".
   - `--disable-pinch`: no accidental zooming.
   - Close it with Alt+F4 from a keyboard.

   For a fully locked-down tablet, Windows 11 Pro's **Assigned Access** (Settings → Accounts → Other users →
   Kiosk) runs Edge as the only app for a dedicated local account.
4. **Touch gestures.**
   - Settings → Bluetooth & devices → Touch → turn off **three- and four-finger gestures**.
   - On Pro editions, gpedit → Computer Configuration → Administrative Templates → Windows Components →
     Edge UI → **Allow edge swipe: Disabled**. This stops swipes from the screen edges opening Windows panels.
5. **Power.**
   - Settings → System → Power: screen and sleep set to **Never** while plugged in. The panel already dims
     itself to a clock at night.
   - Set Windows Update **active hours** to cover the day.
   - Turn on auto sign-in (`netplwiz`, or Settings → Accounts → Sign-in options), so the tablet comes back on
     its own after an update reboot.
6. **HA sidebar.** Collapse it with its menu button. Edge remembers that per browser. The panel has its own
   navigation, so nothing else is needed.
7. **Optional: HASS.Agent.** It's a Windows companion for HA. It can turn the screen off at night and wake it on
   motion, or report the tablet's battery to HA.

**Holds on touch.** Hold-to-lock, the grown-up button and the other hold controls block Windows' press-and-hold
right-click, and text selection is off across the panel. If a hold still opens a context menu on this tablet,
turn off **Press and hold for right-click** (Pen & Windows Ink / Touch settings).
