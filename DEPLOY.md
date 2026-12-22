# Deploying the family dashboard

The dashboard is one file, `dash.js`, plus a tiny `loader.js`. Home Assistant serves them from
`/config/www/family-dash/` (the `/local/family-dash/` URL). The house settings live in a Home Assistant
package, not in the bundle, because anything under `/local/` can be fetched without logging in. `dash.js`
holds no entity ids or names.

An install is these files under `/config`:

| File | What it is |
|---|---|
| `www/family-dash/dash.js`, `loader.js` | The dashboard |
| `packages/family_dash.yaml` | The panel and your house settings |
| `packages/family_dash_arr.yaml` (optional) | TV & Movies: fixed calls to Sonarr and Radarr, and their address helpers (§3b) |
| `custom_components/house_chores/` (optional) | House chores: the chore list in Rooms, stored in HA (§3c) |
| `packages/family_dash_updater.yaml` + `family_dash/update.py` | Signed updates: a sensor that watches GitHub, and the action that installs a release after checking its signature |

## 1. Install from GitHub (one command)

**Before you start**
- Install HA's **Terminal & SSH** add-on.
- Add this to the end of `configuration.yaml`, or merge it into your existing `homeassistant:` block. It loads
  only the dashboard's two files:
  ```yaml
  homeassistant:
    packages:
      family_dash: !include packages/family_dash.yaml
      family_dash_updater: !include packages/family_dash_updater.yaml
  ```
- The repo needs at least one **signed** release (section 4).

**Then, in the add-on's terminal:**
```bash
curl -fsSL https://raw.githubusercontent.com/drtcode/hass-family-dash/6388b4978a1c75c2bef711e197eb2e1f3623d3d3/install.sh | bash -s -- drtcode/hass-family-dash hSov+K7LK82cehi06SCb3jPrRTyuQtQ33SUmRufIn6A= 6388b4978a1c75c2bef711e197eb2e1f3623d3d3
```

The three arguments:
- `drtcode/hass-family-dash` is the repo to install from.
- `hSov…n6A=` is the publisher's public key. Releases must be signed with the matching passphrase.
- The last argument is the commit the installer files come from, the same one as in the URL. Pinning it means
  a later change to the repo can't change what this command runs. To use a newer installer, swap in a newer
  commit in both places.

**What it does**
1. Finds the newest signed release. If the newest release isn't signed yet, it stops and changes nothing.
2. Puts `update.py` (with the public key), `family_dash_updater.yaml` and `loader.js` in place.
3. Adds `family_dash.yaml` with no house settings (pure discovery), unless you already have one. It never
   overwrites yours.
4. Runs `ha core check`, then `ha core restart`.
5. Installs the release. HA checks the signature itself. Most add-ons aren't allowed to call HA's API, so the
   installer usually prints this last step for you to run in **Developer tools → Actions** (YAML mode):
   ```yaml
   action: shell_command.family_dash_update
   data:
     version: v0.2.0
   ```
   The response should say `Installed v0.2.0`. **Home** then appears in the sidebar, at `/family`.

Running it again is safe: it never downgrades and never touches your house settings.

**Add your house settings** (optional, but needed for the family, kid-safe users, renames and so on):
make `house.config.json` (README → Settings), run `npm run package`, copy `deploy/family_dash.yaml` over
`/config/packages/family_dash.yaml`, then restart HA.

## 2. Manual install (Samba or SSH, no signed updates)

1. `npm install && npm run build && npm run package`
2. Copy `dist/dash.js` and `dist/loader.js` to `/config/www/family-dash/`.
3. Copy `deploy/family_dash.yaml` to `/config/packages/family_dash.yaml`.
4. In `configuration.yaml`, include only the panel package. Leave out the updater line, because that file
   won't exist:
   ```yaml
   homeassistant:
     packages:
       family_dash: !include packages/family_dash.yaml
   ```
5. Developer tools → YAML → **Check configuration**, then restart HA.

To update a manual install, copy a new `dash.js` over the old one. Screens pick it up on their next reload
(`loader.js` reads the version at the top of `dash.js`), with no restart.

**Caching (v0.10.0):** `loader.js` checks the first 256 bytes of `dash.js` on each load and imports
`dash.js?v=<version>`, so the browser keeps the full file until a new release is installed. If that check fails or takes
over 2 seconds, it falls back to the old 10-minute stamp. The signed updater replaces only `dash.js`, so installs
from before v0.10.0 need the new `loader.js` once: re-run the installer, or copy `loader.js` from the release to
`/config/www/family-dash/`. Until then admins see a reminder on the dashboard (tap it to hide).

## 3. Updating

- **New releases:** within 6 hours of a release being signed, admins see **Update vX.Y.Z ready** on the
  dashboard. Hold the button to install. HA checks the signature and the screen you're on reloads. Every other screen
  (the tablet too) notices the new version within 10 minutes and reloads itself after a minute without a
  touch. The tablet and other non-admin users never see the button.
- **Check sooner:** HA looks for releases every 6 hours. To look now: ⚙ Settings → **Updates** → **Check now**
  (admins). A newer release shows **Hold to update** right there. Fallback: Developer tools → Actions →
  `homeassistant.update_entity` with `sensor.family_dash_latest`.
- **Run an installer line again** when the release notes say so: ⚙ Settings → **Updates** → **Installer line** → pick
  the one, **Copy**, paste it into the Terminal & SSH add-on. (On plain http some browsers can't copy: press and hold
  the line instead.) The line pins the commit of the release you are running, so install an update first. It is there
  only when signed updates are set up.
- **New devices** need nothing. The panel discovers lights, switches, thermostats, cameras, media, locks, leak
  sensors, calendars and people from Home Assistant's own areas and floors. Give a device a room in HA and it
  shows up in Rooms.
- **Live cameras** use Home Assistant's own streaming: WebRTC through HA's built-in go2rtc (most RTSP cameras), or
  HLS on iPhones. The camera's stream must already play in HA's own camera dialog; if it doesn't, the dashboard
  falls back to the MJPEG stream, then to snapshots. Nothing to set up in the dashboard.
- **House settings** (`house.config.json`): `npm run package`, copy `deploy/family_dash.yaml` over, then
  restart HA. `panel_custom` is read at startup.

## 3b. TV & Movies (Sonarr, Radarr). Optional

Media gets **TV** and **Movies** tabs when Home Assistant can talk to Sonarr and/or Radarr. They show posters, what's
missing, what's downloading, and **Find missing**. Set up either one, or both.

**How it works.** One small package, `packages/family_dash_arr.yaml`, holds fixed `rest_command`s. They read, search,
add, change a quality profile, turn Watching on or off (v0.22) and mark a show or movie for delete (v0.24: make the
"delete" tag and add it to one title), undo that (v0.32: take one tag off one title), and replace a download (v0.30: remove one queue item from the download client, blocklist that copy and search again): nothing in the library is deleted (Replace removes one download from the download client) and there is no free-form path, and ids are whole numbers. The addresses live in two
helpers (`input_text.family_dash_sonarr_url`, `…_radarr_url`) that you set from the dashboard; HA checks each one is a
plain `http(s)://host[:port][/path]` before using it. The API keys stay in HA's `secrets.yaml`: the dashboard has no
key field, and the browser never sees them.

1. **Install, once.** In the Terminal & SSH add-on, run the installer with `--arr` first. Settings → Movies & TV
   shows this exact line with your repo, key and the release's commit filled in, with **Copy**:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- --arr OWNER/REPO PUBKEY COMMIT
   ```
   It backs up `configuration.yaml` and `secrets.yaml`, adds the package and its line under `packages:`, adds
   placeholder keys, runs `ha core check` (and puts everything back if that fails), then restarts HA.
2. **Keys.** In Sonarr (and Radarr): Settings → General → **API Key**. Paste them into `/config/secrets.yaml`
   yourself, over the placeholders, never in a chat or the repo:
   ```yaml
   sonarr_api_key: "paste-the-sonarr-key"
   radarr_api_key: "paste-the-radarr-key"
   ```
   Then restart HA (`ha core restart`). Secrets are read at startup.
3. **Addresses.** Signed in as an admin: Settings → **Movies & TV**. Enter the address HA uses to reach each app,
   e.g. `http://192.0.2.10:8989` (include a URL base like `/sonarr` if it has one), tap **Save**, then **Test**:
   **Connected ✓ (v4.0)**, **Key wrong (401)** or **Can't reach**.

**Self-signed HTTPS.** If Sonarr or Radarr uses its own certificate, tick **Accept self-signed certificate** under its
address in Settings → Movies & TV (Test says **Certificate not trusted** until you do). HA then uses a twin of each call
with `verify_ssl: false` for that app only. The traffic is still encrypted, but HA no longer checks who answers, so
someone on your home network could pretend to be Sonarr and read the key. If the app also serves plain `http://` at
home, that's equally fine. No switch shown? Your package predates v0.18.1: run the `--arr` line again.

The package isn't delivered by the dashboard's signed updates. If a future release changes it, the changelog says so:
run the same `--arr` line again with the new version.

**If something's off**
- **"Key wrong (401)"** or **"Sonarr key is wrong (see DEPLOY)":** the key in `secrets.yaml` doesn't match the app. Copy it again and restart HA.
- **"Certificate not trusted":** a self-signed certificate. Tick **Accept self-signed certificate** (above).
- **"Can't reach":** the address isn't reachable from HA's own network, or Sonarr is down.
- **Tabs show "Not set up"** (admins only): the package is installed but no address is saved yet. Others see no tabs.
- **Posters** come from the public TVDB/TMDB image sites, sent with no referrer. Offline, the tiles show initials instead.
- **Movie previews (v0.23.0+).** A movie's **Preview** button plays its trailer from `www.youtube-nocookie.com`, so the tablet must reach that host (and YouTube's video hosts). A network that blocks them shows *The preview didn't load*, or the browser's own error page inside the window. Settings → Movies & TV → **Movie previews** turns it off. No new `--arr` line is needed: Radarr already sends the trailer id.

**Adding shows and movies (v0.19.0+).** Run the `--arr` line again once to get the new calls (search, add, quality,
library folders); Settings → Movies & TV shows the line until you do. Then, in Settings → Movies & TV:
- **What kids can do:** *Kids can add or preview up to* (Nothing · G/TV-Y, TV-G · PG/TV-PG (default) · PG-13/TV-14 · Anything),
  *Kids can find missing* (on) and *Kids can add or preview unrated* (off). Anything above asks for a grown-up's PIN.
  The limit here applies when no PIN kid is signed in.
- **Quality** (admins, SD v0.20+): a table of **4K · HD · SD** × Sonarr profile · Radarr profile. HD unset = the first
  profile (so HD is always offered); SD and 4K unset = *Not offered*. **Make default / ✓ Default** picks what new ones get;
  an app that doesn't offer that tier uses the nearest (HD, then SD, then 4K).
- **Folders** (admins): a folder per app for **Family** (the shared folder) and for each person, picked from the app's own root folders,
  plus the default (✓ Default: who is preselected on Add). A person without one uses Family's; unset, the app's first root folder.
  The column **Add or preview up to** gives each PIN kid their own limit (**Same as the house** leaves them on the house's);
  give a kid a PIN first (Settings → PINs).
- **Tags on Add** (admins, v0.19.1+): name any of the app's tags to use it on Add; unnamed tags stay hidden. Each named tag is
  **Optional** (a chip, starts off), **Pre-selected** (a chip, starts on) or **Always** (no chip, always sent) (v0.20+). These apply
  to kids' adds too; kids can untick a pre-selected tag. A tag Sonarr/Radarr no longer has is never sent.
- The SD | HD | 4K switch (in Add and on a show) lists only the tiers mapped for that app (one tier: just its label). On a show
  it's locked on the kid-safe tablet; on Add (v0.21+) a kid may pick another tier, and **Add** then asks for the PIN.
- **Refresh** (↻ next to Add, v0.20+) reads the library again; after an add it also reloads by itself (now, 3 s and 10 s).

**Add (v0.21+).** **Add a show / Add a movie** opens a search. Each result shows its rating; **Add** on one opens its
choices beside it (on a phone, from the bottom): **For** (Family or a person, which picks the folder), **First season ·
New episodes · Every episode** (a movie: **When it's out · Right away**), **SD | HD | 4K** and the tag chips (Optional
starts off, Pre-selected starts on; Always tags aren't shown and are always sent). Then **Cancel** or **Add**. The sheet
remembers your last picks for the next result while it stays open (a new search keeps them; Cancel doesn't change them);
opened again from Media it starts from the house defaults. On the kid-safe tablet **Add** asks for a grown-up's PIN when
the rating is above the kids' limit (or unrated, unless allowed) or the quality isn't the default, every time; after the
PIN you're back on the same results.

**Finding a title (v0.21+).** Above the posters: **Find in TV / Find in Movies** filters as you type (every word must
match; accents and case don't matter), **To do first · A–Z** sorts, and **Missing only** keeps what's missing. With 20 or
more titles an **A–Z strip** runs beside the posters: tap a letter (it switches to A–Z and jumps), or drag along it and
a big letter shows where you are. "The", "A" and "An" at the start are skipped; titles starting with a digit are under #.
Search and order are for this visit only.

**A show's page (v0.22+).** Tap a poster: the poster, title and when it airs ("Sundays at 7 pm", "Next: Sun 7 pm",
"Back Mar 4", "Ended"), whose folder it's in ("In Mia's folder" / "In the family folder") and its named tags; then
**Quality** (SD | HD | 4K), the seasons (newest first, what's coming up on top) with what's missing, and **Find the N
missing episodes**. Each season has a **Watching / Not watching** switch, and a movie has one for itself:
- **Watching a season** means what Sonarr's own season switch does: the season's flag (for episodes still to come)
  **and every episode in it**, those already downloaded included. Turning it off stops Sonarr looking for that season's
  missing episodes, so they leave the missing count. A movie's switch is its Radarr flag.
- A show that's off in Sonarr itself shows "Not watching this show. Turn it on in Sonarr first." and no switches (the
  dashboard never changes the whole show).
- On the kid-safe tablet the switches ask for a grown-up's PIN both ways.
- New calls: `family_dash_sonarr_set_season` (`POST /api/v3/seasonpass`), `family_dash_sonarr_set_episodes`
  (`PUT /api/v3/episode/monitor`) and `family_dash_radarr_set_monitored` (`PUT /api/v3/movie/editor`), each with its
  `_insecure` twin. **Run the `--arr` installer line again (v0.22)** to get them; until then the page says so and has
  no switches.

**Outages.** If Sonarr or Radarr stops answering (two misses in a row), Media says so, keeps what it last had, and Now
shows a notice until it's back. Away from Media, the dashboard checks each app's status every 5 minutes (2 while one is down).

**Know the limit.** Every signed-in HA user, the kid-safe tablet included, can run these actions; any rest_command
is open to any user. Reading and searching are harmless, but the add and quality calls work too: someone who opens
HA's developer tools (or its API) as the tablet user could add a show above the kids' limit. The limits, like hiding
things on the tablet, are a choice the dashboard makes, not something HA enforces. Gated in the dashboard only:
- adding a title above the kids' limit (or unrated, unless allowed); a signed-in PIN kid's own limit takes the house's place;
- a quality other than the default, on Add and on a show's page;
- **Find missing** / **Find all missing** when *Kids can find missing* is off;
- **Watching / Not watching** (v0.22). Unwatching changes the episode flags in Sonarr, and the tablet user can call it
  through HA's API like any other action here;
- **Delete** (v0.24): it tags a title "delete" in Sonarr or Radarr, and the dashboard hides it. The dashboard only ever
  sends the "delete" tag, but the HA call takes any tag id: anyone who can call HA's API can add any one existing tag to
  any one title (tags can steer an indexer, download client, release profile or notification). It never deletes anything, so
  the worst case is a title hidden, or a title steered by a tag, until a grown-up fixes the tag in Sonarr or Radarr.
- **The Marked for delete list and Undo** (v0.32): the list shows what Delete hid, and Undo takes the "delete" tag off one
  title. The dashboard only ever sends the "delete" tag, but the HA call takes any tag id: anyone who can call HA's API can
  take any one existing tag off any one title. The worst case is a hidden title coming back, or a title losing a tag that
  steers it, until a grown-up puts the tag back in Sonarr or Radarr. Nothing is deleted.
- **Replace** (v0.30): it removes one download from the download client, blocklists that copy and starts a search for another. The HA call takes any whole-number queue id, so anyone who can call HA's API can drop any one download, one at a time. The worst case is a dropped download, that copy blocklisted (a grown-up can remove it from the Blocklist in Sonarr or Radarr) and a new search; nothing in the library is lost. The PIN keeps small hands out; it is not a boundary.

Replace removes one download from the download client; nothing in the library is deleted.

## 3c. House chores. Optional

Rooms gets a chore list when the **House chores** integration is installed: each room card shows its most urgent
chore, a room's sheet has a Chores side, and **All chores** and **Chore report** sit under the floor tabs. Without the
integration Rooms looks as it did, and nothing else in the dashboard changes.

**How it works.** A small Home Assistant integration, `custom_components/house_chores/`, keeps the chores and what was
done in one SQLite file, `/config/house_chores.db`. Home Assistant's backups include `/config`, so the chores and their
history are in them. The dashboard talks to the integration through Home Assistant's own connection, so only people
signed in to HA can read or change chores. Nothing leaves the house, and the integration needs no extra Python
packages. It is not part of the signed release: the installer line pins one commit and checks every file against the
list in `deploy/chores.files` (`npm test` keeps that list current).

1. **Install, once.** In the Terminal & SSH add-on, run the installer with `--chores` first, with your repo, public key
   and the full commit id of the release (a tag can be moved, a commit can't; the same values as the `--arr` line;
   Settings → Updates → **Installer line** → **House chores** shows it once the integration is loaded):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- --chores OWNER/REPO PUBKEY COMMIT
   ```
   It downloads the integration's files, checks each one's SHA-256 against the list, swaps the folder in as one step
   (the old folder comes back if anything fails), runs `ha core check` and restarts HA. It never edits
   `configuration.yaml`.
2. **Add it.** In Home Assistant: Settings → Devices & services → **Add integration** → **House chores**. One entry
   is all a house needs. Reload the dashboard: Rooms now shows chores.
3. **Daily summary (optional).** Switch it on in the dashboard (Manage chores). Then, on the integration's page,
   choose **Configure** and pick **Send to** (one or more `notify` services, such as a phone's) and **Send at** (the
   time). It sends one message a day with what is overdue and due today, and stays quiet when there is nothing to say.
4. **Updating.** When the changelog says **Run the `--chores` installer line again**, do; otherwise the integration
   stays as it is. Your chores are not touched, and the database upgrades itself.

**Sensors.** The integration adds **Overdue** and **Due today** counts (`sensor.house_chores_overdue`,
`sensor.house_chores_due_today`) for automations and cards, and the services `house_chores.complete`, `skip`, `snooze`,
`restart_schedule` and `add_chore` for automations and voice (Developer tools → Actions lists them).

**Know the limit.** Any signed-in HA user, the kid-safe tablet included, can change chores through HA's API, as they
can switch a light. The wall tablet is view only until a PIN (a PIN kid's PIN allows Done and Undo), but the PIN keeps
small hands out; it is not a boundary.
Every change is logged with the HA user who made it.

**Removing it.** Settings → Devices & services → House chores → ⋮ → **Delete**, then delete
`/config/custom_components/house_chores/` and restart HA. To forget the chores too, delete `/config/house_chores.db`;
keep it if you may add the integration again. The `--chores` line changes nothing else, so there is nothing more to undo.

## 4. Publishing a release (maintainer)

### Release checklist

1. Bump `version` in `package.json`.
2. A `CHANGELOG.md` section for it: **Changed** for behaviour that's different; **"Run the `--arr` installer line
   again"** when `deploy/family_dash_arr.yaml` changed (run `node scripts/arr-package.mjs` after the bump: it
   records the new package in `deploy/arr.hash`), or else **"No need to run `--arr` again"**.
3. README.md and DEPLOY.md updated for every user-visible change, setting, harness flag and new gated action
   (the "Know the limit" lists).
4. `npm run build` (512 KB at most), `npm test`, the PR check passes (job **test, build, test:ui** on the pull request: it runs
   `npm test`, the build and `npm run test:ui` on `fixtures.sample/`), `npm run shots` (look at them).
5. Then `npm run release -- vX.Y.Z`.

`npm test` fails on `build/vX.Y.Z` until `package.json` and `CHANGELOG.md` say vX.Y.Z.

`npm test` (which the release build also runs) fails when `package.json` and the top CHANGELOG section disagree, or
when the arr package changed without the "Run the `--arr` installer line again" line. `npm run release` asks before
going on when `src/` or `deploy/` changed since the last release but neither README.md nor DEPLOY.md did (`--yes`
only warns).

Releases are signed with a key that comes from **a passphrase only the maintainer knows**. The same passphrase
always gives the same key, so nothing needs storing or backing up. Installs hold only the public half, which
can check a signature but never make one. The signature (`dash.js.sig`) and the public key are public. Only
the passphrase is secret.

**Each release, on your own computer** (Node 22+, git, and the `gh` CLI logged in): one command.
```
npm run release -- v0.13.0
```
It:
1. Pulls main and stops unless your copy is clean and the same as GitHub's.
2. Checks that `package.json` says 0.13.0 and `CHANGELOG.md` has a `## v0.13.0` section.
3. Shows that section and the commits since the last tag, then asks y/N.
4. Tags main and pushes the tag. If the tag already exists (usually the Release workflow tagged it when the
   release PR merged), it checks that the tagged commit has the right version and is on main, and skips tagging.
5. Waits for GitHub Actions to build the release (about 2 minutes). It stops early if the build fails.
6. Asks for the passphrase (hidden), signs, and uploads `dash.js.sig`.

`--dry-run` runs the checks only. `--yes` skips the y/N question (it's needed outside a terminal). The
passphrase is only ever typed into the hidden prompt: never in arguments, environment variables or files.

**Who does what:** when a PR that bumps `package.json`'s version merges to main, the Release workflow builds and
tests that commit, tags it and publishes the release (a failed build leaves no tag; it shows as a red Release run
on main). You can also start it from Actions > Release > Run workflow, with a commit on main. Claude never tags
or signs. Only you sign, on your computer.

**Old branches:** after a merge, `npm run cleanup` (same computer setup) lists the branches that are safe to
delete: every commit already on GitHub's main, no open pull request, not main, and not the branch you're on. A
round still in progress keeps its branches. It asks y/N, then deletes them on GitHub and here (`git branch -d`,
which refuses anything unmerged). `--dry-run` only lists; `--yes` skips the question. Tags are never touched.

**By hand, if you prefer:**
1. `git pull`, then `git tag v0.3.0 && git push origin v0.3.0`.
2. Wait about 2 minutes. GitHub Actions (`.github/workflows/release.yml`) builds and tests the release, then
   publishes `dash.js`, `loader.js` and `dash.js.sha256`.
3. `npm run sign -- v0.3.0`, then type the passphrase. This downloads that exact `dash.js`, checks that the
   passphrase matches the public key in `deploy/updater.json`, signs, and uploads `dash.js.sig` to the
   release.

Sign after the release is built, because the signature covers the exact file GitHub built.

**What `update.py` checks before installing**
- The version format is `vX.Y.Z`.
- The release is newer than what's installed (no downgrades).
- The signature covers this exact version and file, and was made with the passphrase behind the public key.

If any check fails, nothing changes and the dashboard shows why. Any HA user could trigger the action through
the API, but all it can ever install is a newer release the maintainer signed.

**Keys**
- **Show the public key:** `npm run sign -- --pubkey`. The same passphrase always prints the same key.
- **New passphrase:** put the new public key in `deploy/updater.json` and push. Then re-run the installer, or
  edit `PUBKEY` in `/config/family_dash/update.py`, so HA trusts the new key.
- **Your own fork:** choose your own passphrase and put your repo and public key in `deploy/updater.json`.
  Then install with your repo and key in the command above. The repo must be public, or the sensor and
  downloads need a GitHub token.

## 5. The wall tablet (Windows)

This guide uses a Windows tablet running Microsoft Edge in kiosk mode.

1. **HA user.** Use a non-admin user named exactly as in `kidSafeUsers` (e.g. `Kiosk`). That user gets the
   kid-safe profile and the night clock. In HA, turn on **Can only log in from the local network** for it.
   Sign in once in Edge and tick **Keep me logged in**.
2. **Start URL.** Use the **local** address, e.g. `http://homeassistant.local:8123/family` or the HA box's IP.
   That way the tablet keeps working when the internet is down.
3. **Kiosk shortcut.** Create a shortcut, put it in `shell:startup` so it opens at login, and give it this target:
   ```
   "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk http://homeassistant.local:8123/family --edge-kiosk-type=fullscreen --no-first-run --overscroll-history-navigation=0 --disable-pinch
   ```
   - `--kiosk … fullscreen`: no address bar or tabs.
   - `--overscroll-history-navigation=0`: a swipe can't go "back". The dashboard also blocks this while it's open
     and uses sideways swipes itself (sections, art). **If a swipe ever goes back a page**, check that the
     shortcut's Target still has this flag (right-click the shortcut → Properties).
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
6. **HA sidebar.** Sign in as the tablet user, open **Profile**, and turn on **Always hide the sidebar**
   (stored per browser). The dashboard then shows **Exit** at the bottom of its rail:
   - On the kid-safe login, Exit shows only in adult mode: tap it and HA's sidebar slides out over the dashboard.
     Other logins hold it **4 s**.
   - After **1 minute** without a touch, the sidebar closes again. If the kid-safe user went to another HA
     page, the tablet returns to the dashboard. Grown-ups on their own devices are never moved.
   - With the sidebar hidden, opening it changes no setting, so it always goes back to hidden.
   - Exit only appears where HA hides its sidebar. Phones keep the ☰ button in the header.
   - This uses HA's own sidebar events (`hass-toggle-menu`). After a big HA upgrade, check that Exit still opens it.
7. **Optional: HASS.Agent.** It's a Windows companion for HA. It can turn the screen off at night and wake it on
   motion, or report the tablet's battery to HA.

**PINs.** PIN only: there is no grown-up hold.
- **Setting PINs:** an admin signs in anywhere (their phone) → ⚙ Settings → **PINs**. Each person has a row. **Set now**
  opens PIN setup on the tablet for that one person for 10 minutes; they tap their name on Now and choose a 4-digit PIN.
  **Allow PIN setup on the tablet for 10 min** opens it for everyone: the tablet shows "PIN setup open · 9:41 left" and
  each person taps **PIN**, picks their name and sets one. While it is open for everyone, whoever is at the tablet can set
  the PIN of a grown-up who has none, so use **Set now** for kids. **Close PIN setup now** ends either early. Closing, or **Set now** for
  someone else, also stops a pad that is already asking for a new PIN. The tablet
  times the 10 minutes on its own clock, so a phone and tablet whose clocks differ a little still work; a request more than
  15 minutes old is ignored. A tablet still on an older version opens setup for everyone until it reloads.
- **Kid PINs:** **Give a kid PIN** (or **Make this a kid PIN**) on a person's row, then they choose a PIN. No HA login is
  needed. It unlocks that kid's **Add or preview up to** limit and ticking chores done; nothing else.
- **Who has a PIN:** on the tablet, enter a grown-up's PIN, then **PINs**. The admin's phone can't read it.
- **Forgot a PIN?** Another adult unlocks, taps **PINs**, and clears or changes it (the same screen resets the pause
  after wrong tries). **Nobody remembers one?** An admin taps **Reset tablet PINs** (hold), which clears every PIN and
  the pauses once, then allows setup again.
- **No admin at hand?** Then there's no adult mode on the tablet until one is: that's on purpose.
- The admin controls are HA system data (`family-dash-pin-admin`): every login can read it, only admins can write it
  (HA checks). The PINs themselves live in the tablet user's HA profile data (`family-dash-pins`), hashed; kids' PINs are
  kept apart from the grown-ups'. Every tablet signed in as that user shares them.
- Who appears: the people on Now. Grown-ups are those with an HA user, except kid-safe users and PIN kids (set `adults`
  to choose).

**Settings (⚙).** Saved in Home Assistant, never in `/local` or the browser (the table below lists every place):
- *House:* HA's frontend system data, key `family-dash-settings`. Every logged-in user can read it; only admins can
  write it (HA checks this). Admin logins edit it from the ⚙ sheet; every screen applies a change at once.
- *Tablet:* the kid-safe login's own profile data (same key). In adult mode, a grown-up whose PIN is in
  `settingsAdults` (default: `adults`) edits it; it applies to every screen signed in as that login. **Use house
  settings** clears it. Admin logins can't see it.
- Both are checked field by field when read; unknown keys are dropped. Who is kid-safe, who is an adult,
  `settingsAdults` and `updateSensor` come only from the YAML, so no saved setting can loosen the tablet's locks. One
  exception, saved by admins for the house only: which kids have a PIN (`pinKids`) and each kid's own limit
  (`arr.limits`).
  Like the PINs, the tablet layer is UI-only: a determined kid could write it through HA's API, which would change
  only what the dashboard shows.
- Home Assistant versions without system data: the sheet is read-only and the YAML applies.

### Where settings are stored

| Layer | Where | Who writes | What |
|---|---|---|---|
| YAML | `packages/family_dash.yaml` (`panel_custom` config, from `house.config.json`) | you: the file, then restart HA | README → Settings. **Only here:** `kidSafeUsers`, `adults`, `settingsAdults`, `updateSensor` |
| House | HA system data `family-dash-settings` | admins (HA checks) | the ⚙ sheet. **House-only:** `grownUpSeconds`, `pinKids`, `arr` (the quality map and default, Family's and each person's folders, the default person, each PIN kid's limit, tag names and modes) |
| Tablet | the kid-safe login's user data `family-dash-settings` | a `settingsAdults` grown-up in adult mode | per-tablet overrides, except house-only ones |
| PIN admin / PINs | system data `family-dash-pin-admin`; user data `family-dash-pins` (hashed) | admins / adults and PIN kids | the setup window (and who it is for); the PINs, kids' apart, and the wrong-try counts |
| Secrets | HA `secrets.yaml`: `sonarr_api_key`, `radarr_api_key` | you: the file, then restart HA | never in the dashboard, the browser, `/local` or the repo |
| Arr helpers | `input_text.family_dash_{sonarr,radarr}_url`, `input_boolean.family_dash_{sonarr,radarr}_insecure` | admins, from ⚙ | the addresses; the self-signed switch |
| This browser | localStorage | each screen on its own | `family-dash-grade` (the day/evening override); `family-dash-calendar` (the calendar range, which calendars you hid and the one you used last, by entity id: these ids can contain names); `family-dash-art` (the current painting); `family-dash-loader-hint` (a dismissed reminder); `family-dash-bust` (a cache stamp). No secrets |

**Art mode** (off by default) fetches paintings from `openaccess-api.clevelandart.org` / `openaccess-cdn.clevelandart.org`,
`api.artic.edu` / `www.artic.edu`, or `collectionapi.metmuseum.org` and its image host (Auto tries them in that order). Only the style term is sent. The chosen painting is remembered per screen in the browser.

**Holds on touch.** The panel blocks the browser's long-press menu everywhere except text fields, and text
selection is off across the panel. If a hold still opens a context menu
on the tablet, turn off **Press and hold for right-click** (Pen & Windows Ink / Touch settings).

**Know the limit.** The kid-safe profile only changes what the dashboard shows. A PIN (a grown-up's or a kid's) keeps
young kids out; it is not a lock: the tablet's HA user can read its own profile data, and 4 digits can be guessed offline. Adding and deleting calendar events is also
blocked only in the dashboard: the tablet's HA user can still change calendars through HA's API. On the kid-safe tablet, Exit shows
only in adult mode, so a kid who learns a PIN can reach HA's other pages; they still can't do more there than the
tablet's HA user is allowed to. HA has no per-device
permissions, so the tablet's HA user can still call any action through HA's API. Edge kiosk mode and the
local-network-only login are what keep that out of reach.

A PIN kid's sign-in opens only their own rating limit for Add and Preview, and marking chores done. Gated only in the
dashboard (the tablet's HA user can still do them through HA's API): climate, unlocking, switches
and fans; adding, editing and deleting calendar events; settings and PINs; and, with TV & Movies (§3b), adding a title
above the kids' limit, a quality other than the default (on Add and on a show), Find missing when kids can't, and
Watching / Not watching (it changes Sonarr's episode flags), Delete (it tags a title in Sonarr or Radarr), the Marked for delete list and its Undo (it takes that tag off again) and Replace (it drops one download from the download client). Preview above the kids' limit is gated only on this screen; the trailer itself is public on YouTube. The trailer is whatever video TMDB lists for the movie; the dashboard can't check it.
