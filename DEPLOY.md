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
| `packages/family_dash_updater.yaml` + `family_dash/update.py` | Signed updates: a sensor that watches GitHub, the action that installs a release after checking its signatures, and a sensor that says which files Home Assistant loaded |

**Hold to update** (§3) keeps all of these current, except your `family_dash.yaml` and `configuration.yaml`, which it
never touches. It updates TV & Movies and House chores only when they are installed.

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
curl -fsSL https://raw.githubusercontent.com/drtcode/hass-family-dash/eb1927c45153d6ba3556171ab3ae643f95d00393/install.sh | bash -s -- drtcode/hass-family-dash hSov+K7LK82cehi06SCb3jPrRTyuQtQ33SUmRufIn6A= eb1927c45153d6ba3556171ab3ae643f95d00393
```

The three arguments:
- `drtcode/hass-family-dash` is the repo to install from.
- `hSov…n6A=` is the publisher's public key. Releases must be signed with the matching passphrase.
- The last argument is the commit the installer files come from, the same one as in the URL. Pinning it means
  a later change to the repo can't change what this command runs. To use a newer installer, swap in a newer
  commit in both places.

**What it does.** One run covers every part.
1. Stops, and changes nothing, when the line's commit is older than what is installed ("Copy the line again from
   Settings → Updates.").
2. Finds the latest signed release: the highest one with both signatures among the last 30, drafts and pre-releases
   left out. A newer release that still waits for its signature is passed over, and the run says so. When no release is
   signed, a house without `dash.js` stops here. A house with `dash.js` only skips step 6, and says so. It also skips
   step 6 when the latest signed release is older than the line, so it never goes backwards.
3. Downloads and checks every file. It backs up each file it will write.
4. Puts `update.py` (with the public key), `family_dash_updater.yaml` and `loader.js` in place, plus TV & Movies and
   House chores when they are installed. Add either for the first time from Settings, or with `--arr` or `--chores`
   (§3b, §3c); the flags
   go before the repo, in any order. It adds `family_dash.yaml` with no house settings (pure discovery), unless you
   already have one. It never overwrites yours.
5. Runs `ha core check` once (a problem puts every file back), then `ha core restart` once.
6. Installs the release. HA checks the signature itself. Most add-ons aren't allowed to call HA's API, so the
   installer usually prints this last step for you to run in **Developer tools → Actions** (YAML mode):
   ```yaml
   action: shell_command.family_dash_update
   data:
     version: v0.2.0
   ```
   The response should say `Installed v0.2.0`. **Home** then appears in the sidebar, at `/family`. If the response says
   `restart`, open Home as an admin and hold **Hold to restart**.

   When the release isn't the line's version and brings other packages or House chores, the installer checks the
   configuration again and restarts once more. If that check fails, it takes the release back and stops with 6.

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
over 2 seconds, it falls back to the old 10-minute stamp. Installs from before v0.10.0 need the new `loader.js` once:
run the installer line, or copy `loader.js` from the release to `/config/www/family-dash/`. Until then admins see a
reminder on the dashboard (tap it to hide). From v0.34.0 **Hold to update** replaces `loader.js` too.

**An old cached copy:** a browser can keep an old `loader.js` after the file in Home Assistant is current. That screen
says it has an old copy. Tap the version number (bottom right) on it: it fetches `loader.js` again and reloads.

## 3. Updating

- **New releases:** within 6 hours of a release being signed, admins see **Update vX.Y.Z ready** on the
  dashboard. HA offers the highest signed release among the last 30, so a newer one that still waits for its
  signature doesn't hide it. (The updater from before v0.38.0 looks at the newest release only, until you hold
  **Hold to restart**.) **Hold to update** installs it. HA checks both signatures and puts every file in place (`dash.js`,
  `loader.js`, the updater, and TV & Movies and House chores when installed), and the screen you're on reloads. Every
  other screen (the tablet too) notices the new version within 10 minutes and reloads itself after a minute without a
  touch. The tablet and other non-admin users never see the button.
- **Stop offering a release:** to stop offering a signed release, mark it as a pre-release on GitHub. **Set as latest
  release** on an older one doesn't.
- **Hold to restart:** when a release changes a file Home Assistant reads only at start (a package or House chores),
  the dashboard checks the configuration right away. If the check fails, every old file comes back and the screen says
  so. If it passes, nothing restarts: **Restart Home Assistant to finish the update** stays on Now and in Settings →
  **Updates** until an admin holds **Hold to restart**. That checks the configuration again, then restarts
  (automations stop for about a minute). Any other restart (a power cut, a Home Assistant update) loads the new files
  too. Until a restart, the new dashboard runs with the old files, and what needs the new ones stays hidden. A newer
  release installed meanwhile needs the same one restart.
- **An update that stops half way** (the connection drops, or the browser closes before the check): the same notice
  shows later, and **Hold to restart** checks first and takes the update back if Home Assistant says no. If Home
  Assistant restarts before that with a bad configuration, it starts in recovery mode: run the installer line.
- **Check sooner:** HA looks for signed releases every 6 hours. To look now: ⚙ Settings → **Updates** → **Check now**
  (admins). A newer release shows **Hold to update** right there. Fallback: Developer tools → Actions →
  `homeassistant.update_entity` with `sensor.family_dash_latest`.
- **Run the installer line** when the release notes or Settings say so: ⚙ Settings → **Updates** → **Installer line**,
  **Copy**, paste it into the Terminal & SSH add-on. (On plain http some browsers can't copy: press and hold the line
  instead.) The line pins the commit of the release you are running, so install an update first. Settings says why to run
  it: the updater is older than v0.34.0 (run it once), the dashboard and its files don't match, some files are out of
  date, or only when the release notes say so. It is there only when signed updates are set up, and not while a restart
  waits.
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
"delete" tag and add it to one title), undo that (v0.32: take one tag off one title), and replace a download (v0.30: remove one queue item from the download client, blocklist that copy and search again): nothing in the library is deleted (Replace removes one download from the download client) and there is no free-form path, and ids are whole numbers. Each address lives in a
helper that the dashboard makes when you tap **Save** (`input_text.family_dash_sonarr_address`, `…_radarr_address`; HA's
helper list shows them as "Family dash Sonarr address" and "… Radarr address"), as its unit of measurement. The same
helper holds **Accept self-signed certificate**, as its pattern. Only an admin can make or change one: HA refuses everyone
else. Each call checks that the address is a plain `http(s)://host[:port][/path]` before using it. The API keys stay in HA's `secrets.yaml`: the dashboard has no
key field, and the browser never sees them.

1. **Install, once.** Signed in as an admin: Settings → **Movies & TV** → **Hold to install**. The updater puts in the
   package from the signed release that is installed, and nothing else. It needs signed updates (§1) and the updater
   from v0.42.0, which **Hold to update** brings. The section then shows what is left:
   1. **Keys.** In Sonarr (and Radarr): Settings → General → **API Key**. Add both lines to `/config/secrets.yaml`
      yourself, never in a chat or the repo. With only one app, leave the other line as it is:
      ```yaml
      sonarr_api_key: "paste-the-sonarr-key"
      radarr_api_key: "paste-the-radarr-key"
      ```
   2. **Line.** In `configuration.yaml`, add this under the `family_dash_updater` line, with the same spaces in front:
      ```yaml
          family_dash_arr: !include packages/family_dash_arr.yaml
      ```
   3. **Hold to restart.** It restarts only when the keys are there, the line too, and the configuration check passes.
      In a layout the updater can't see, it can't check for the line.

   With `packages: !include_dir_named packages` there is no line to add, and **Hold to install** asks for the keys
   first: Home Assistant loads the file at its next start, and a missing key stops it from starting. With any other
   layout it asks for the keys first too, and you load `packages/family_dash_arr.yaml` the way your other packages load.

   **The other way: the installer.** In the Terminal & SSH add-on, run it with `--arr`:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- --arr OWNER/REPO PUBKEY COMMIT
   ```
   It backs up `configuration.yaml` and `secrets.yaml`, adds the package and its line under `packages:`, adds
   placeholder keys, runs `ha core check` (and puts everything back if that fails), then restarts HA. Settings →
   Movies & TV shows this exact line, with your repo, key and the release's commit filled in, when it can't install
   the package itself.
2. **Keys**, after the installer. Paste them into `/config/secrets.yaml` over the placeholders, then restart HA
   (`ha core restart`). Secrets are read at startup.

   Later releases update the package with **Hold to update**, whichever way it came.
3. **Addresses.** Signed in as an admin: Settings → **Movies & TV**. Enter the address HA uses to reach each app,
   e.g. `http://192.0.2.10:8989` (include a URL base like `/sonarr` if it has one), tap **Save**, then **Test**:
   **Connected ✓ (v4.0)**, **Key wrong (401)**, **Can't reach** or, for an `https://` address, **Can't reach, or its
   certificate isn't trusted**. Only an admin can change an address.

**Once, after updating to v0.45.0**, if Sonarr or Radarr uses its own certificate: **Hold to update**, then, signed in
as an admin, open Settings → **Movies & TV** and tick **Accept self-signed certificate** again for each such app. It says
**Saved. Used after the restart.** Then **Hold to restart**. Until then TV and Movies go on working with the old switch.
Nothing is ticked for you: any signed-in user could have turned the old switch on. Forgot? Tick it after the restart.

Coming from before v0.43.0: write both addresses down first, and after the restart enter them in Settings → **Movies &
TV** and tap **Save**. The TV and Movies tabs are hidden for the family until then. If someone you don't trust could sign
in to Home Assistant before v0.43.0, make a new API key in each app (Settings → General), put it in `secrets.yaml` and
restart.

After the restart Home Assistant may list the removed helpers as unavailable (two addresses marked "(old)" and two
switches). An admin can delete them.

**Self-signed HTTPS.** If Sonarr or Radarr uses its own certificate, tick **Accept self-signed certificate** under its
address in Settings → Movies & TV (Test says **Can't reach, or its certificate isn't trusted** until you do). Only an
admin can. HA then uses a twin of each call with `verify_ssl: false` for that app only. The traffic is still encrypted,
but HA no longer checks who answers, so someone on your home network could pretend to be Sonarr and read the key. If the
app also serves plain `http://` at home, that's equally fine.

**Hold to update** keeps the package current (from v0.34.0), and **Hold to restart** appears when Home Assistant has to
restart to load it. An older updater needs the installer line once.

**If something's off**
- **"Key wrong (401)"** or **"Sonarr key is wrong (see DEPLOY)":** the key in `secrets.yaml` doesn't match the app. Copy it again and restart HA.
- **"Can't reach, or its certificate isn't trusted"** (or **"Certificate not trusted"**): the app is down or out of HA's reach, or it uses a self-signed certificate. For a certificate, tick **Accept self-signed certificate** (above).
- **"Can't reach":** the address isn't reachable from HA's own network, or Sonarr is down.
- **Tabs show "Not set up"** (admins only): the package is installed but no address is saved yet. Others see no tabs.
  Coming from before v0.43.0 this is expected: open Settings → **Movies & TV**, enter each address and tap **Save**.
- **"Couldn't save"** under an address: that login isn't an admin, or the address helper was renamed in HA. Rename it back.
- **Posters** come from the public TVDB/TMDB image sites, sent with no referrer. Offline, the tiles show initials instead.
- **Movie previews (v0.23.0+).** A movie's **Preview** button plays its trailer from `www.youtube-nocookie.com`, so the tablet must reach that host (and YouTube's video hosts). A network that blocks them shows *The preview didn't load*, or the browser's own error page inside the window. Settings → Movies & TV → **Movie previews** turns it off. No new `--arr` line is needed: Radarr already sends the trailer id.

**Adding shows and movies (v0.19.0+).** A package from before them lacks the calls (search, add, quality,
library folders): run the installer line once; Settings → Movies & TV shows the line until you do. Then, in Settings → Movies & TV:
- **Quality** (admins, SD v0.20+): a table of **4K · HD · SD** × Sonarr profile · Radarr profile. HD unset = the first
  profile (so HD is always offered); SD and 4K unset = *Not offered*. **Make default / ✓ Default** picks what new ones get;
  an app that doesn't offer that tier uses the nearest (HD, then SD, then 4K).
- **Folders** (admins): a folder per app for **Family** (the shared folder) and for each person, picked from the app's own root folders,
  plus the default (✓ Default: who is preselected on Add; a signed-in kid's Add starts on the kid). A person without one uses Family's; unset, the app's first root folder.
  The kids' rules are here too. In the column **Add or preview up to**, the **Family** row is the house limit (Nothing · G/TV-Y, TV-G ·
  PG/TV-PG (default) · PG-13/TV-14 · Anything), which applies when no PIN kid is signed in; each PIN kid can have their own
  (**Same as the house** leaves them on the house's); give a kid a PIN first (Settings → People). Under the table: *Kids can find
  missing* (on) and *Kids can add or preview unrated* (off). Anything above the limit asks for a grown-up's PIN. The **Save** at
  the end of Movies & TV saves all of it. On the kid-safe tablet the same three settings are under **What kids can do**.
- **Tags on Add** (admins, v0.19.1+): name any of the app's tags to use it on Add; unnamed tags
  sit under **Hidden tags**, closed, and move up after **Save**. Each named tag is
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
  `_insecure` twin. A package from before v0.22 lacks them: run the installer line. Until then the page says so and has
  no switches.

**Missing only with Watching off (v0.34).** A read call, `family_dash_sonarr_missing_off`
(`GET /api/v3/wanted/missing?monitored=false`, with its `_insecure` twin), says which unwatched shows have an aired
episode without a file. With an older package, no answer yet, or more than 2000 such episodes, the dashboard estimates
from the season counts, as before.

**Outages.** If Sonarr or Radarr stops answering (two misses in a row), Media says so, keeps what it last had, and Now
shows a notice until it's back. Away from Media, the dashboard checks each app's status every 5 minutes (2 while one is down).

**Know the limit.** Every signed-in HA user, the kid-safe tablet included, can run these actions; any rest_command
is open to any user. Only an admin can change the two addresses or turn the certificate check off, but any signed-in user can read the
addresses and run the calls. Once an admin has ticked **Accept self-signed certificate**, the check is off for that app
for everyone's calls, and someone who can also pretend to be Sonarr or Radarr on your home network could read the key. Reading and searching are harmless, but the add and quality calls work too: someone who opens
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

With signed updates, any signed-in HA user can also start an install of a newer signed release, which includes code that runs inside Home Assistant, and can take one back before its restart. They can also add TV & Movies or House chores from the signed release that is installed. It does nothing until Home Assistant restarts, and only an admin can restart from the dashboard. With a packages folder and both keys already in `secrets.yaml`, the next restart, whoever starts it, loads the TV & Movies calls, and then every signed-in user can use them (§3b).

## 3c. House chores. Optional

Rooms gets a chore list when the **House chores** integration is installed: each room card shows its most urgent
chore, a room's sheet has a Chores side, and **All chores** and **Chore report** sit under the floor tabs. Without the
integration Rooms looks as it did, and nothing else in the dashboard changes.

**How it works.** A small Home Assistant integration, `custom_components/house_chores/`, keeps the chores and what was
done in one SQLite file, `/config/house_chores.db`. Home Assistant's backups include `/config`, so the chores, their
history and their photos are in them (a photo is 300 KB at most from the dashboard). The dashboard talks to the integration through Home Assistant's own connection, so only people
signed in to HA can read or change chores. Nothing leaves the house, and the integration needs no extra Python
packages. Before a new version changes the database's layout, House chores copies it to
`/config/house_chores.before-upgrade.db`. There is one copy: the next such upgrade replaces it. Home Assistant's backups
include it, a photo you remove later stays in it, and you can delete it. If the copy can't be made (a full disk), nothing
is changed, chores stay off, and the next start tries again. From v0.34.0 it is part of the signed release, so **Hold to update** keeps it current. The first install is **Hold to
install** in Settings, from that release, or the installer line, which pins one commit and checks every file against the
list in `deploy/chores.files` (`npm test` keeps that list current).

1. **Install, once.** Signed in as an admin: Settings → **House chores** → **Hold to install**, then **Hold to
   restart**. The updater puts in the integration from the signed release that is installed (signed updates, §1, and an
   updater from v0.42.0). It needs no line and no keys.

   **The other way: the installer.** In the Terminal & SSH add-on, run it with `--chores`, with your repo, public key
   and the full commit id of the release (a tag can be moved, a commit can't; the same values as the line in Settings →
   Updates → **Installer line**):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/COMMIT/install.sh | bash -s -- --chores OWNER/REPO PUBKEY COMMIT
   ```
   It downloads the integration's files, checks each one's SHA-256 against the list, swaps the folder in as one step
   (the old folder comes back if anything fails), runs `ha core check` and restarts HA. It never edits
   `configuration.yaml`.
2. **Add it.** After the restart, in Home Assistant: Settings → Devices & services → **Add integration** → **House
   chores**. One entry is all a house needs. Reload the dashboard: Rooms now shows chores.
3. **Daily summary (optional).** Switch it on in the dashboard (Manage chores). Then, on the integration's page,
   choose **Configure** and pick **Send to** (one or more `notify` services, such as a phone's) and **Send at** (the
   time). It sends one message a day with what is overdue and due today, and stays quiet when there is nothing to say.
   A chore that belongs to someone has their first name after it ("Toilet (Robin)"), so it shows on the lock screen of
   each phone picked.
4. **Updating.** **Hold to update** brings the new version and **Hold to restart** loads it. Your chores are not touched,
   and the database upgrades itself.

**Linking a person.** **Settings → People → More → Link to Home Assistant** (a person listed by name only) moves their chores,
archived ones too, and their streak to their new `person.` key, with the websocket command `house_chores/person/move`. It is
admin only. Before **Hold to restart** brings the new House chores, linking someone who has chores or a streak says so and
changes nothing.

**Sensors.** The integration adds **Overdue** and **Due today** counts (`sensor.house_chores_overdue`,
`sensor.house_chores_due_today`) for automations and cards, and the services `house_chores.complete`, `skip`, `snooze`,
`restart_schedule` and `add_chore` for automations and voice (Developer tools → Actions lists them). `complete` and
`add_chore` take an optional `person`: a `person.` entity id, or, for someone listed by name only, `name:` and the name in lower
case, with anything but a–z and 0–9 as `-` (`name:mary-jane`). On `complete` it says who the chore counts for (without it, nobody, also on a chore that belongs to someone); on
`add_chore` it says who the chore is for.

**Know the limit.** Any signed-in HA user, the kid-safe tablet included, can change chores through HA's API, as they
can switch a light. The wall tablet is view only until a PIN (a PIN kid's PIN allows Done and Undo on their own chores and the
ones for anyone, and changing that PIN), but the PIN keeps small hands out; it is not a boundary. Who may tick whose chore is a
rule of the dashboard alone: Home Assistant doesn't check it. Photos can be read by any signed-in user, like the chores.
Every change is logged with the HA user who made it.
With signed updates, any signed-in HA user can also start an install of a newer signed release, which includes code that runs inside Home Assistant, and can take one back before its restart. They can also add TV & Movies or House chores from the signed release that is installed. It does nothing until Home Assistant restarts, and only an admin can restart from the dashboard. With a packages folder and both keys already in `secrets.yaml`, the next restart, whoever starts it, loads the TV & Movies calls, and then every signed-in user can use them (§3b).

**Removing it.** Settings → Devices & services → House chores → ⋮ → **Delete**, then delete
`/config/custom_components/house_chores/` and restart HA. To forget the chores too, delete `/config/house_chores.db`
and the copy, `/config/house_chores.before-upgrade.db`; keep them if you may add the integration again. The `--chores` flag adds nothing else, so there is nothing more to undo.

## 4. Publishing a release (maintainer)

### Release checklist

1. Bump `version` in `package.json`.
2. After the bump, run these three in this order (the marker covers the other two):
   `node scripts/arr-package.mjs`, `node scripts/chores-package.mjs`, `node scripts/ha-files.mjs`.
3. A `CHANGELOG.md` section for it: **Changed** for behaviour that's different. When a package or House chores changed
   (`deploy/ha.hash` got a new line), it says **Hold to restart after this update**, or **Run the installer line** when a
   run of it is what's needed.
4. README.md and DEPLOY.md updated for every user-visible change, setting, harness flag and new gated action
   (the "Know the limit" lists).
5. Check that the release works with the restart files of the one before it: an install runs the new `dash.js` with
   them until someone restarts. Hide what needs a newer package or integration, as `&arrold=` and `?chores=old` test.
6. When `install.sh`, `deploy/` or `custom_components/` changed, pin the installer lines in README.md and DEPLOY.md
   again: commit the code first, then put that commit's full id in both lines in a later docs commit. Release pull
   requests are merged, not squashed, so the commit reaches main.
7. `npm run build` (600 KB at most), `npm test`, the PR check passes (job **test, build, test:ui** on the pull request: it covers
   `npm test`, the build, `node scripts/audit.mjs` and `npm run test:ui` on `fixtures.sample/`), `npm run shots` (look at them).
8. Then `npm run release -- vX.Y.Z`.

`npm test` fails on `build/vX.Y.Z` until `package.json` and `CHANGELOG.md` say vX.Y.Z.

`npm test` (which the release build also runs) fails when `package.json` and the top CHANGELOG section disagree, when
restart files changed without a line that says so, when the marker, `deploy/ha.hash` or `deploy/chores.files` is out of
date, or when the installer lines pin different commits or an old `install.sh`, `deploy/` or `custom_components/`. `npm run release` asks before
going on when `src/` or `deploy/` changed since the last release but neither README.md nor DEPLOY.md did (`--yes`
only warns).

Releases are signed with a key that comes from **a passphrase only the maintainer knows**. The same passphrase
always gives the same key, so nothing needs storing or backing up. Installs hold only the public half, which
can check a signature but never make one. The signatures (`dash.js.sig`, `ha-files.json.sig`) and the public key are
public. Only the passphrase is secret. A signed release runs code inside Home Assistant, which can read
`secrets.yaml` and control every device, so guard it.

**Each release, on your own computer** (Node 22.13+, git, and the `gh` CLI logged in): one command.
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
6. Builds the HA files (`ha-files.json`) and `dash.js` again from the tag, on your computer (`npm ci --ignore-scripts` and a build in a
   temporary folder, about a minute), and stops when GitHub's differ. Nothing is signed then.
7. Lists the HA files that changed since the newest **signed** release. Read the list: it is your check before signing. If the
   `git diff` it prints shows no change to a listed file, the tag was moved: don't sign.
   A release counts as signed only when its signatures check out with your public key; one that has a `dash.js.sig`
   that doesn't is named in a warning and passed over.
8. Asks for the passphrase once (hidden), signs both files, and uploads `ha-files.json.sig` first and `dash.js.sig` last,
   so a half-signed release is never offered: HA passes over a release without both signatures and offers the
   highest one that has them.

`--skip-dash-check` leaves out the `dash.js` build in step 6 and prints a warning, for a computer that builds it
differently (`npm run release -- vX.Y.Z --skip-dash-check`, or the same flag on `npm run sign`). The HA files are always
checked. `--dry-run` runs the checks only. `--yes` skips the y/N question (it's needed outside a terminal). The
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
   publishes `dash.js`, `loader.js`, `dash.js.sha256` and `ha-files.json`.
3. `git fetch --tags`, then `npm run sign -- v0.3.0`, and type the passphrase. This downloads the exact files GitHub
   built, checks them against the tag (as above), checks that the passphrase matches the public key in
   `deploy/updater.json`, signs, and uploads the signatures to the release.

Sign after the release is built, because the signatures cover the exact files GitHub built.

**The advisory check.** The PR check runs `node scripts/audit.mjs`. An advisory in shipped code (`dependencies` in
`package.json`) fails it. One in a build tool only warns. No answer from npm warns and passes. The release workflow
doesn't run it.

**What `update.py` checks before installing**
- The version format is `vX.Y.Z`, and the release is newer than what's installed (no downgrades).
- Both signatures (`dash.js`, `ha-files.json`) cover this exact version and file, and were made with the passphrase
  behind the public key. The two are different kinds, so neither can stand in for the other.
- `ha-files.json` is for the version asked for, and writes only `update.py`, the two packages, `loader.js` and files
  inside `custom_components/house_chores/`. Never `configuration.yaml`, `secrets.yaml` or `family_dash.yaml`.
- Every `.py` file compiles. The new `update.py` and updater package get this install's own repo and public key, so a
  release can't change by accident which key is trusted.
- TV & Movies and House chores are updated only when they are installed.

**Adding a part.** `add-arr` and `add-chores` put TV & Movies or House chores in place for the first time, from the
release that is installed, with the same signature and content checks. They write that one file or folder and nothing
else. `add-arr` outside the named layout of §1 first wants both key names in `secrets.yaml`. `status` says which parts
are there and whether the line and the key names are. It reads configuration.yaml and secrets.yaml to see whether the
line and the key names are there. It never writes them and never prints a value.

It downloads within 40 seconds, runs one install at a time, and puts the old files back when a swap fails half way. It
never restarts Home Assistant. `undo` puts back the files Home Assistant still runs, only until its restart. If any check
fails, nothing changes and the dashboard shows why. Exit codes: 2 usage, 3 not newer, 4 download, 5 too large,
6 signature, 7 bad content, 8 install failed, 9 another run, 10 nothing to take back, 11 an update waits for its
restart, 12 the keys first, 13 no signed release is installed. 11 to 13 come from `add-arr` and `add-chores`.

**Know the limit.** Any HA user could trigger the action through the API, but all it can ever do is install a newer
release the maintainer signed, take back one that waits for its restart, or add TV & Movies or House chores from the
signed release that is installed. An added part does nothing until Home Assistant restarts, and only an admin can
restart from the dashboard. With a packages folder and both keys already in `secrets.yaml`, the next restart, whoever
starts it, loads the TV & Movies calls, and then every signed-in user can use them (§3b).

**Keys**
- **Show the public key:** `npm run sign -- --pubkey`. The same passphrase always prints the same key.
- **New passphrase:** put the new public key in `deploy/updater.json` and push. Then re-run the installer, or
  edit `PUBKEY` in `/config/family_dash/update.py`, so HA trusts the new key.
- **Your own fork:** choose your own passphrase and put your repo and public key in `deploy/updater.json`.
  Then install with your repo and key in the command above. The repo must be public, or the sensor and
  downloads need a GitHub token.
- **The rebuild at signing runs npm packages:** vite and its plugins run on your computer just before you type the
  passphrase, so a bad package could run code there; install scripts don't run, and the build gets neither
  `FAMILY_DASH_PASSPHRASE` nor `GH_TOKEN` or `GITHUB_TOKEN`.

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
- **Setting PINs:** an admin signs in anywhere (their phone) → ⚙ Settings → **People**. Each person has a row. **Set PIN**
  (the key button; for a grown-up who could be a PIN kid, the key and then **Set PIN**) opens PIN setup on the tablet for that one person for 10 minutes; they tap their name on Now and choose a 4-digit PIN.
  Under **PINs**, at the end of the section, **Allow PIN setup on the tablet for 10 min** opens it for everyone: the tablet shows "PIN setup open · 9:41 left" and
  each person taps **PIN**, picks their name and sets one. While it is open for everyone, whoever is at the tablet can set
  the PIN of a grown-up who has none, so use **Set PIN** for kids. **Close PIN setup now** ends either early. Closing, or **Set PIN** for
  someone else, also stops a pad that is already asking for a new PIN. The tablet
  times the 10 minutes on its own clock, so a phone and tablet whose clocks differ a little still work, and a reload of the page keeps the time left; a request more than
  15 minutes old is ignored. A tablet still on an older version opens setup for everyone until it reloads.
- **Kid PINs:** the key button on a person's row (for a grown-up with a login: the key, then **Make kid PIN**), then they choose a PIN. **Remove PIN** (a hold) ends it, and closes PIN setup that is open for that person. **Hold to reset** (Settings → Reset) closes a setup open for one person too. They must be on the People list. No HA login is
  needed. It unlocks that kid's **Add or preview up to** limit and ticking their own chores and the ones for anyone done, and lets them change their own PIN
  (**Change PIN** in the amber bar: the current PIN, then the new one twice, with no setup window); nothing else.
- **Who has a PIN:** on the tablet, enter a grown-up's PIN, then **PINs**. The admin's phone can't read it.
- **Forgot a PIN?** Another adult unlocks, taps **PINs**, and clears or changes it (the same screen resets the pause
  after wrong tries). **Nobody remembers one?** An admin taps **Reset tablet PINs** (hold), which clears every PIN and
  the pauses once, then allows setup again.
- **No admin at hand?** Then there's no adult mode on the tablet until one is: that's on purpose.
- The admin controls are HA system data (`family-dash-pin-admin`): every login can read it, only admins can write it
  (HA checks). The PINs themselves live in the tablet user's HA profile data (`family-dash-pins`), hashed; kids' PINs are
  kept apart from the grown-ups'. Every tablet signed in as that user shares them.
- Who appears: the people on Now. Grown-ups are those with an HA user, except kid-safe users and PIN kids (set `adults`
  to choose). An admin adds someone in ⚙ Settings → People → **Add a person**. A person on the house's or the YAML's
  hide list is off every screen and the PIN pad (a tablet's own hide list can't hide or show people).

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
| House | HA system data `family-dash-settings` | admins (HA checks) | the ⚙ sheet. **House-only:** `grownUpSeconds`, `pinKids`, `removedKids` (PIN kids removed from the People list: never grown-ups by default, until added again), `links` (name-only people linked to a Home Assistant person, the newest 30: the tablet moves their kid PIN from these), `arr` (the quality map and default, Family's and each person's folders, the default person, each PIN kid's limit, tag names and modes) |
| Tablet | the kid-safe login's user data `family-dash-settings` | a `settingsAdults` grown-up in adult mode | per-tablet overrides, except house-only ones |
| PIN admin / PINs | system data `family-dash-pin-admin`; user data `family-dash-pins` (hashed) | admins / adults and PIN kids | the setup window (and who it is for); the PINs, kids' apart, the wrong-try counts, and `linksSeen` (the links already carried out) |
| Secrets | HA `secrets.yaml`: `sonarr_api_key`, `radarr_api_key` | you: the file, then restart HA | never in the dashboard, the browser, `/local` or the repo |
| Arr helpers | `input_text.family_dash_{sonarr,radarr}_address` (the address, as its unit of measurement; **Accept self-signed certificate**, as its pattern) | admins (HA checks) | the addresses; the self-signed choice |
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

A PIN kid's sign-in opens only their own rating limit for Add and Preview, marking their own chores and the ones for anyone done
(the dashboard alone holds that rule), and changing their own PIN.
Gated only in the dashboard (the tablet's HA user can still do them through HA's API): climate, unlocking, switches
and fans; adding, editing and deleting calendar events; settings and PINs; and, with TV & Movies (§3b), adding a title
above the kids' limit, a quality other than the default (on Add and on a show), Find missing when kids can't, and
Watching / Not watching (it changes Sonarr's episode flags), Delete (it tags a title in Sonarr or Radarr), the Marked for delete list and its Undo (it takes that tag off again) and Replace (it drops one download from the download client). Preview above the kids' limit is gated only on this screen; the trailer itself is public on YouTube. The trailer is whatever video TMDB lists for the movie; the dashboard can't check it.
