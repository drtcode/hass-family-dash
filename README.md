# Family dashboard

A custom Home Assistant panel for the family: a wall tablet first, phones second. It finds your devices from
Home Assistant's own rooms and floors, so it works with no setup, and updates itself with releases you sign.

## Getting started

1. **Load the packages.** Add this to the end of `configuration.yaml`, or merge it into your
   `homeassistant:` block:
   ```yaml
   homeassistant:
     packages:
       family_dash: !include packages/family_dash.yaml
       family_dash_updater: !include packages/family_dash_updater.yaml
   ```
2. **Install.** In HA's **Terminal & SSH** add-on:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/drtcode/hass-family-dash/dcaeb51802dcfa2b9556205bbfc6e42adb1af9e6/install.sh | bash -s -- drtcode/hass-family-dash hSov+K7LK82cehi06SCb3jPrRTyuQtQ33SUmRufIn6A= dcaeb51802dcfa2b9556205bbfc6e42adb1af9e6
   ```
   If it ends by printing a **Developer tools → Actions** step, run that step in HA. If the response says
   `restart`, open Home as an admin and hold **Hold to restart**.
3. **Open Home** in the sidebar (`/family`). Everything is discovered.
4. **Optional:** add your family, a kid-safe tablet user and renames (see Settings below).
5. **Updates:** admins see **Update ready** on the dashboard. **Hold to update** installs the dashboard and its files
   in Home Assistant, TV & Movies and House chores included. When a release needs a restart, **Hold to restart** appears
   too: Home Assistant restarts when you hold it, not before. To look right away: ⚙ Settings → **Updates** →
   **Check now**. Under it, **Installer line** has one command for the Terminal & SSH add-on with a **Copy** button. It
   covers every installed part and says when a run is needed; otherwise run it only when the release notes say so. It
   pins the commit of the release you are running. Manual installs (no update sensor) don't show it.

[DEPLOY.md](DEPLOY.md) has the details: what the installer does, manual install, publishing and signing
releases, and setting up a Windows wall tablet.

| View | What it does |
|---|---|
| **Now** | Clock, greeting, weather, who's home; an attention strip (doors, leaks, batteries, garbage day); today's agenda (on the wall tablet, fewer events when the left column is full, with a line that says how many more); warmth per room; appliances at a glance (time left, done, problems in red); forecast with rain drops (more drops, more rain; the chance of rain only when no amount is forecast); scenes and lights (as many as fit, **N more** for the rest). Tap an appliance, batteries, the forecast or an event for details |
| **Rooms** | Every room, floor by floor (from HA's areas): its lights and switches, appliances, temperature and humidity, air quality (PM2.5, VOC), what's playing, leak sensors. Cards are one size. On the tablet a card shows one row of controls (two at most, plus a media line when there are one or two controls); the rest are under **+N more** (a full-size tap target). While a leak sensor in the room is wet, the card shows only Water detected and **+N more**. Tap a room's name or **+N more** for everything in it. Phone cards show up to four controls |
| **Climate** | Every thermostat and heater: mode (Off, Heat, Cool…) and −/+ targets, locked on the kid-safe tablet until a grown-up enters their PIN |
| **Calendar** | Today, 3 days, a week or a month grid; filter by calendar (remembered on each screen; a calendar hidden in Settings (Names and hiding) is hidden everywhere: Now, chore reminders and the Calendar view). Grown-ups can add events (with notes; the form starts on the calendar used last), edit them and delete them (hold 1.2 s), on calendars that allow it. Edit needs a calendar that supports updates: Local Calendar does; Google and CalDAV often don’t, so Edit hides there. Editing a repeating event changes that one time only. Tap **Today** on Now to get here |
| **Security** | Front door lock (hold to lock or unlock), door contact, a Leaks card (every leak sensor: Dry, Wet or Offline, with its battery), camera snapshots; tap one for live video, nearly full screen: WebRTC or HLS the way Home Assistant's own player does it, else the MJPEG stream, else a snapshot every 10 s. The badge says **Live** or **Snapshot**; the stream stops when the sheet closes or the screen sleeps |
| **Media** | **Playing · TV · Movies** (TV and Movies with Sonarr/Radarr set up: see [TV & Movies](#tv--movies) below). Playing: anything playing, with artwork, transport and volume; everything else as tiles, split into screens, speakers and speaker groups. A TV that is on gets play/pause; **Turn on** only where the TV supports it |

Also built in:
- **Day and evening palettes**, switched by `sun.sun`, with a manual override on the rail.
- **Kid-safe profile** for the tablet user. Lights always work, but climate, unlocking, and switches and fans
  (which can run heaters or tools) need a grown-up: **tap your name** on Now (or **PIN** on the other screens) and enter your
  4-digit PIN. Kid-safe is the quiet default; in adult mode an amber **Adult mode · Name** bar runs across the top of every
  screen, with **Lock**. Adult mode ends after 2 minutes without a touch, with **Lock**, or at night.
- **PINs:** an admin opens **Settings → People** on their phone. Each person's row says what they are (**Grown-up**,
  **Kid PIN**, or why they have no PIN) and has a key button. **Set PIN** (the key) opens PIN setup on the tablet for
  that one person, for 10 minutes: they tap their name on Now and choose a PIN. For a grown-up who could be a PIN kid, the
  key asks first: **Set PIN** or **Make kid PIN**. A grown-up the YAML `adults` names who isn't on the list has a row
  too. Each person on the list also has a **More** button (⋮): **Remove**, and for someone listed by name only **Link to
  Home Assistant** and **Hide** (see Settings). Under **PINs**, at the end of the section, **Allow PIN setup on the tablet for
  10 min** opens it for everyone (an amber "PIN setup open" note shows); while it is open for everyone, whoever is at
  the tablet can set the PIN of a grown-up who has none, so use **Set PIN** for kids. **Close PIN setup now** ends it
  early (a pad already asking for a new PIN saves nothing; a reload of the tablet starts no new 10 minutes), and **Reset tablet PINs** clears them all. The admin's phone can't see who has a PIN: on the tablet, enter a
  grown-up's PIN and tap **PINs**, which says **PIN set** or **No PIN** and changes or clears any PIN. Five wrong tries
  pause that person's pad for a minute (longer each time): the grown-ups share one count, each kid has their own, and
  **Reset tries** clears them all. PINs are stored hashed in the tablet user's HA profile data, so all kid-safe tablets
  share them; no YAML, no restart. A name with no letter A to Z or digit can't have a PIN unless Home Assistant has a
  person for them.
- **Kid PINs** (older kids): in **Settings → People**, the key button on their row gives a kid PIN. For someone who
  counts as a grown-up only because they have a login, tap the key and pick **Make kid PIN**. No Home Assistant login is needed. They must be on the People list. Signed in, a kid sees an amber
  **Kai is signed in** bar with **Change PIN** and **Lock** (on a phone the bar shows the name alone), and the tablet stays
  kid-safe. Their PIN unlocks two things only: Add and
  Preview up to **their own limit** (see Kids' limits), and ticking their own chores and the ones for anyone done, with Undo. Climate, locks, switches,
  fans, Delete, Replace, Watching, a quality other than the default, Settings, Exit and calendar changes stay grown-up
  only, and Find missing follows the house setting. It ends like adult mode: idle, **Lock**, **Sleep** or the night
  clock. A kid PIN never becomes a grown-up PIN, also if the person later gets a login. Someone the YAML `adults` names
  is always a grown-up. **Remove PIN** (hold the key with a minus) ends it, and so does **Hold to reset** (Settings → Reset); a person with a login then counts as a grown-up again. Both also close PIN setup that is open for that person. Two people
  listed by name only whose names give the same key (`Kai B.` and `Kai-B`) share one PIN. A person listed by name who
  now has a Home Assistant person keeps their kid PIN with **Link to Home Assistant** (see Settings).
  **Change PIN** (in the amber bar) lets a signed-in kid change their own PIN: the current one, then the new one twice.
  No grown-up and no PIN setup window are needed. It is off while the screen is offline or Home Assistant is disconnected.
- **Signed updates:** the dashboard offers the newest signed release to admins (one that still waits for its
  signature is passed over), and HA installs it only if it is newer and signed with the maintainer's passphrase. **Hold to update** installs every file and checks Home Assistant's
  configuration when a file it reads at start changed; a problem puts the old files back. Home Assistant restarts only on
  **Hold to restart**.
- **Swipes:** swipe left or right to move through the sections in rail order (it stops at the ends). Swipes on a
  light dim it instead; inside a sheet nothing moves. Touch and pen only.
- **Disconnected:** while this screen is offline or Home Assistant is disconnected, a line at the top of every screen and open sheet says so, and every control that changes something is off and dimmed: it keeps the state it had. Looking around still works, and so do **Lock**, **Sleep** and **Exit**. Unlocking with a PIN works when the screen had read the PINs before. Wrong PIN tries still count, and are saved when the connection is back. Everything comes back with the connection.
- **Night clock:** after a few idle minutes at night, the tablet dims to a clock. The first tap only wakes it.
- **Art mode** (off by default): outside night hours, after a while without a touch, the tablet shows a
  public-domain painting from the Cleveland Museum of Art, the Art Institute of Chicago or The Met (Auto: the
  first that answers), with its title and a small clock. A new
  painting each hour, day or week, by a style you pick from a list (Landscapes, Japanese woodblock prints,
  Winter scenes…), **Surprise me** (a different style each time), or your own words. **Picture:** show the whole
  painting (default) or fill the screen (may crop). The first tap only wakes it. **Swipe left** for another
  painting, **right** for the one before; a swipe keeps the screen asleep. Only the style term is sent to the museum; images are never bundled. Turn it on in **Settings**.
- **Settings (⚙):** on the rail (on a phone, at the end of Now). Admin logins change the dashboard for every
  screen: night hours, low-battery level, how long adult mode lasts, art mode, calendar labels and colours,
  names and hiding, appliance alerts; **Movies & TV** (addresses with Test,
  **Accept self-signed certificate**, the Quality table, Folders with the kids' limits, Tags on Add); **People** (order and colours, adding,
  linking, hiding and removing people, who has which kind of PIN, Set PIN, kid PINs, setup and reset. PIN changes, Link and
  Hide save at once; order, colours, new and removed people wait for **Save**); **Updates** (what runs, Check now, Hold to update, Hold to restart, the installer line). While TV & Movies or House chores isn't set up, its section has **Hold to install** (**Movies & TV**, and **House chores** under it). On the kid-safe tablet, a grown-up whose PIN is
  in `settingsAdults` can change them for that login only (every screen signed in as it); **Use house settings**
  undoes that. Other logins see them read-only. Saved in Home Assistant (not in files), live on every screen.
  **Names and hiding** has a **Hidden now** list above Find. It lists everything the hide list holds: a device or room by name, a pattern as written (“Everything matching”), and anything that is gone from Home Assistant (“Something removed from Home Assistant”). Untick **Hide** and press Save to show it again; until Save the row stays so you can undo a slip. Something you hide with Find joins the list after Save. Settings → Calendars still lists a hidden calendar, marked **Hidden**.
  **Hiding a person** removes them everywhere: Now, Add, chores, PINs and the PIN pad. They can’t unlock the tablet until you
  show them again, and Settings → People marks them **Hidden**. Their PIN, limit and folders are kept. Someone from Home
  Assistant is hidden under **Names and hiding**; someone listed by name only has **Hide** and **Show** under **More** on their
  row (a name with no letter A to Z or digit can’t be hidden). Only the house settings (or the YAML) hide a person: a tablet’s
  own hide list can’t hide or show anyone. **Hiding the front door lock** that `frontDoor` names (or its room) removes the Security card and the unlocked, open
  and jammed alerts, on Now and on the night clock. Hiding only the door or jam sensor keeps the card and its alerts. With no
  `frontDoor` set, a hidden lock is passed over and the next lock becomes the front door.
  **Settings → People → Add a person** lists the people in Home Assistant who are not on the list, with **Add** beside each.
  It says what they will be (a grown-up, or not) before you press **Save**. It is for admins: on the kid-safe tablet, add
  people from the admin’s phone.
  **Remove** (under **More** on a row, or beside someone just added) takes anyone off the list when you press **Save**; a
  line above Save says so, with **Put back**. Removing someone with a kid PIN turns their PIN off. They don’t count as a
  grown-up either, also on a tablet with its own People list, until you add them again or reset the house settings (**Hold to reset**). Their limit, folders and
  assigned chores stay stored. Someone from Home Assistant can be added again; someone listed by name only can’t, after Save.
  **Link to Home Assistant** (under **More**, for someone listed by name only) moves them to their new Home Assistant person:
  their kid PIN, limit, folders, chores and streak go with them, and their name stays. It saves at once and can’t be undone
  (hold **Hold to link**). The tablet moves the kid PIN when it is online. Chores and streaks move after **Hold to restart**
  when House chores is older than the dashboard. Linking or removing someone the YAML `people` lists doesn’t change the YAML,
  so **Hold to reset** brings them back.
  A tablet that saved its own People, names or hide list says so, with a button that returns just that list to the house’s
  (the names go with the hide list). Until
  then it keeps a removed grown-up (not a removed PIN kid), so to end someone’s access on it, clear their PIN (on the tablet:
  **PINs**) and hide them.
  Where each setting is stored: [DEPLOY → Where settings are stored](DEPLOY.md#where-settings-are-stored).

  | Timer | Default | Where |
  |---|---|---|
  | Adult mode ends | 2 min without a touch | `grownUpSeconds` |
  | Night clock | 21:00–06:00, after 3 idle min (kid-safe only) | `night` |
  | Art mode | after 10 idle min, outside night hours (kid-safe only unless "every screen") | Settings → Art mode |
  | Exit closes the sidebar | 1 min idle | — |

  Adult mode ends before art or the night clock come on; either one closes open sheets.
- **Exit to Home Assistant:** where HA's sidebar is hidden (the wall tablet), **Exit** sits at the bottom of the
  rail. On the kid-safe tablet it shows only in adult mode, as a plain tap; other logins hold it 4 s. After a
  minute idle the sidebar closes again, and the kid-safe user is brought back to the dashboard.
- **Sleep:** a rail button on the kid-safe tablet. It shows the Night clock at once (or the painting by day, when
  art mode is on), ends adult mode and closes sheets. The first tap only wakes it.
- **Light tiles:** tap to switch; press and slide sideways to dim (the level follows your finger from where
  it was, with a big % while you slide); press and hold for details (brightness, colour temperature, colour
  presets, and the device's other readings such as power or battery).
- **Warmth:** tap a room on Now for its thermostat: temperature, heating or not, humidity, mode, and the
  target (a Heat to / Cool to range on auto thermostats). Locked in kid-safe mode, like the Climate page.
- **Stays current:** every screen checks the installed version every 10 minutes and reloads itself, when
  nobody is touching it, to pick up the installed release (also an older one, after an update was taken back).
- **Version:** the running version sits in light grey at the bottom right.
- **Short screens:** at about 617px tall (a 1080p tablet at 175% scaling) Now still fits without scrolling.
- **Appliances:** washers, dryers, dishwashers, fridges, freezers, ovens, cooktops and hoods, whatever the brand
  (Home Connect, Whirlpool, LG ThinQ, SmartThings, Miele and others). Each is one tile in its room: time left
  while running, **Done** for two hours (or until the door opens), red when it needs someone. Tap for program,
  progress, door and temperatures, plus start, pause and stop (hold 1.2 s) where the appliance allows remote
  start. Kids can look but not start or stop. Ovens preheat only in adult mode; cooktops never turn on from here.
  Now has an **Appliances** card above Next hours (amber while running, ✓ when done, red when it needs
  someone). An open fridge door, a warm freezer, an oven left on or another problem also shows on Now's strip
  (three chips at most; **+N more** opens the rest).

If a screen looks stale, tap the version number (bottom right). It fetches the dashboard again, past the browser's cache.

## TV & Movies

Optional: Media gets **TV** and **Movies** tabs when Home Assistant can reach Sonarr and/or Radarr through a small
package of fixed calls (no show, movie or file in the library is ever deleted; **Replace** drops one download from the download client; the API keys stay in HA's `secrets.yaml`).
- **Set up** (DEPLOY §3b): signed in as an admin, Settings → Movies & TV → **Hold to install**. Add the line to
  `configuration.yaml` and the keys to `secrets.yaml` (both shown there, with **Copy**), **Hold to restart**, then enter
  each address, tap **Save**, then **Test**. Only an admin can change an address or accept a self-signed certificate. The installer line with `--arr` is the other way.
- **The library:** posters say what's missing, not out yet or not watching, and what a download is doing (**Downloading**, **Adding…**, **Paused**, **Stuck** and the other words the Downloading card uses); episodes and a movie's page say the same word. With several downloads, a title shows the most active one. An unwatched show's poster counts the aired episodes it has no file for (**6 missing**; specials don't count); with a package from before v0.34, or more than 2000 such episodes, it says **Not watching**. **Find all missing**; ↻ **Refresh**.
  **Find in TV** filters as you type (accents and case don't matter); **To do first · A–Z** sorts; **Watching** and
  **Missing only** sit beside them. **Watching** starts on and shows only the titles Sonarr or Radarr watches (monitors);
  turn it off to see only the ones they don't. It never shows both at once. **Missing only** shows what's missing, and follows **Watching**: with Watching off it lists the unwatched titles that have something out which isn't here. For a show that means an episode that has aired and has no file (specials don't count). With a package from before v0.34, or more than 2000 such episodes, the dashboard estimates from the season counts, and then a season that is turned off and has not aired yet counts too.
  Each tab (TV, Movies) remembers its own **Watching**, **Missing only** and order (**To do first** or **A–Z**; a letter tap counts as A–Z) on this screen (the browser keeps them, so another tablet or phone starts with Watching on), and both switches combine with Find. **Nothing found:** when no title on the tab matches your words, **Search for it** opens Add with your words already searched; **Clear** empties Find. If the title is in the library but **Watching** or **Missing only** hides it, only **Clear** shows, with a line such as "2 more with Watching off" that names the switch to change. With 20 or more titles, an **A–Z strip** runs down the side: tap or drag a letter to jump.
- **An old list says so:** when the screen is offline, Home Assistant is disconnected or the app stops answering, a line above the library says why and from what time it is. **Try again** shows when only the app is down. A title’s sheet says the same about its own app. While this screen is offline or Home Assistant is disconnected, both give only the time: the line at the top says why.
- **Downloading:** each row says what the download is doing: the time left (or **Starting**), **Adding…**, **Paused**, **Waiting**, **Stuck**, **Failed**, **Offline** (the download client can't be reached) or **Can’t add** (done, but Sonarr or Radarr can't add it: a grown-up looks there, or uses **Replace**). The card counts them, such as "3 active · 1 paused · 1 waiting".
- **Add a show / movie:** search, then **Add** on a result opens its choices: who it's for (their folder), which
  episodes (or when, for a movie), SD | HD | 4K and tags. The sheet remembers your picks until it closes.
  **For** starts on the signed-in kid, else on the default from Settings → Movies & TV → **Folders**, else on Family.
- **Add is off while Sonarr or Radarr isn't answering** (two misses in a row), the screen is offline or Home Assistant is disconnected: the header button, Search, every result's Add and **Search for it** fade. The Add sheet says why when the app is down; otherwise the line at the top does. They come back by themselves when the app answers.
- **A show's page:** when it airs, whose folder it's in and its tags; the quality switch; its seasons (newest
  first, what's coming up on top) with the missing episodes and **Find missing**. Each season (and each movie) has a
  **Watching** switch: off, Sonarr stops looking for that season, as with Sonarr's own season switch.
- **Delete (v0.24):** at the bottom of a show's or movie's page. It asks once, then you hold **Hold to delete**. That tags the title
  **delete** in Sonarr or Radarr and hides it everywhere on the dashboard (the lists, the counts, search, Downloading, the missing
  total, Add's results). Nothing is deleted: a grown-up removes it for good in Sonarr or Radarr. Anything tagged **delete** there
  hides too, and removing the tag brings it back at the next refresh. Delete is off while that app can't be reached.
- **Marked for delete and Undo (v0.32):** when something is hidden that way, **N marked for delete** (both apps together) sits below **Find all missing** in the side column on TV and Movies (under the posters on a phone). It lists the hidden shows and movies, each with **Undo**: one tap takes the **delete** tag off and the title shows again. Undo is off while that app can't be reached, the screen is offline or Home Assistant is disconnected. The list says how old it is, and why when the app is down; otherwise the line at the top says why. With an older package the list shows without Undo (run the installer line again). On the kid-safe tablet the button shows a lock and asks a grown-up's PIN before any title shows, and the list closes when adult mode ends.
- **Replace (v0.30):** each **Downloading** row has a button at its right (not on a download that is being added, and not with an older package: run the installer line again). A tap asks "Drop this download and look for another copy?"; hold **Hold to replace** (1.2 s, red). That removes the download from the download client, blocklists that copy and has the app search for another. Nothing in the library is deleted. A season pack is one download shown as one row per episode: the question says "This drops the whole download: N episodes" and every row of the pack goes. The card then says "Looking for another copy of …" for a few seconds. On the kid-safe tablet the button shows a lock and asks a grown-up's PIN first. Each row follows its own app: with Radarr down, a movie row's Replace is off and a show row's is not.
  **On a show's or movie's page (v0.32):** while that title is downloading, a **Downloading** block at the top of the page has one row per download (a season pack is one row) with the same **Replace**, question and PIN.
- **Preview (movies):** a movie's page has a **Preview** button under its title, and so does each movie in Add's results. It plays the movie's
  trailer in a big window over the page; close it, or let the trailer end, to get back. With no trailer, or with no connection or Radarr not
  answering, there is no Preview button at all. Shows have no Preview (Sonarr has no trailers). Trailers play from YouTube (`youtube-nocookie.com`): the tablet sends YouTube the trailer's id and this
  dashboard's address, and YouTube may set cookies once the trailer plays. Links inside the video can't take the tablet out of the dashboard.
  Turn it off in Settings → Movies & TV → **Movie previews**.
- **Kids' limits:** on an admin login they are in Settings → Movies & TV → **Folders**. The **Family** row's **Add or
  preview up to** is the house limit, and **Kids can find missing** and **Kids can add or preview unrated** are under the
  table. One **Save**, at the end of Movies & TV, saves them with the folders and tags. On the kid-safe tablet (and with a
  package too old for Add) they are under **What kids can do**, with their own Save. Each PIN kid can have their own
  **Add or preview up to**, higher or lower than the house limit; unset, it is the house's. The house limit applies when no kid is signed in, so a
  kid with a lower limit gets the house limit by not signing in: set the house limit to the lowest one you want. When a
  title is above the house limit but within some PIN kid's, its button says **PIN**, and the pad offers only the kids
  who may (and the grown-ups); otherwise it says **Grown-up**. Unrated titles and Find missing follow the house settings.
  On the kid-safe tablet, a rating above the limit (for Add and for a movie's Preview), unrated titles (unless allowed), a quality
  other than the default, Watching, Delete, the Marked for delete list and its Undo, Replace, and Find missing (if turned off) ask for a grown-up's PIN.
- **Updating:** **Hold to update** brings the package's new calls; **Hold to restart** appears when they need a restart.

## House chores

Optional: Rooms gets a chore list when the **House chores** integration is installed (a small Home Assistant add-on of
our own; it keeps the chores in `/config/house_chores.db`, which HA's backups include). Without it, Rooms looks as it did.
- **Set up** (DEPLOY §3c): signed in as an admin, Settings → House chores → **Hold to install**, then **Hold to
  restart**, then add **House chores** in Home Assistant's Settings → Devices & services. The installer line with
  `--chores` is the other way. Later releases update it with **Hold to update**.
- **Room cards:** each shows its most urgent chore with a round tick to mark it done, a badge (overdue, today, soon)
  and **+N more**. Tap the name to open the room's sheet. A room with nothing due says when the next chore is.
- **A room's sheet** has a **Controls · Chores** switch. Chores lists everything for that room, by category: **Done**,
  **Snooze** (hide it for a few days), **Skip** (this time only) and **Edit**. Done shows a toast with **Undo** for 8 seconds.
  **Undo** goes away once you may no longer do what it takes back, such as after **Lock**.
- **All chores** and **Chore report** sit on their own bar under the floor tabs. All chores groups by Overdue, Due today and
  Coming up, with filters for category, room and person (**Who**: Everyone, one person's own chores, or **For anyone**; anyone
  who sees All chores has it, the view-only wall tablet too). **Who** starts on you when the dashboard knows who you are (the
  person linked to your Home Assistant login, or on the wall tablet the grown-up or kid who entered a PIN), and on Everyone
  otherwise. So someone with no chores of their own starts on an empty list; pick **Everyone**. The report shows done, on time, overdue and skipped over 30 days, 90 days or 12 months, a
  room by category grid, who did what, and the history (**Download CSV**).
- **Manage chores** (grown-ups): add, edit and archive chores, categories, where whole-house chores show, and the daily summary.
  A chore for the whole house or a whole floor gets a card of its own when no room takes it. Name, category, place, every, show
  early and **Next due** (a date picker) edit in the table itself: change a cell, then **Save** (or **Cancel**) under that row.
  To keep the table narrow, the room shows as its icon (the one set for the area or floor in Home Assistant) and two letters,
  the category as its icon, and **Who** as the person's initial in their colour (a group icon for Anyone). A tap opens the list
  with the full names. A long name takes more lines. The pencil opens the **Edit** form. Moving Next due changes the open due day and clears its snooze; the history shows it as "Restarted (not counted)". The
  snooze default is in the **Edit** form.
- **Adding a chore:** **First due on** is optional. Leave it empty and the chore is first due today plus its "every"; pick a day
  (a past one starts overdue, and ticking it done starts the cycle from today) up to 10 years either side. Tick **several places**
  and the dash makes one independent chore for each (they don't stay linked; edit each on its own).
- **Who** (grown-ups): a chore can belong to one person. Pick **Who** in the add or edit form, or in the **Who** column of
  Manage chores; "Anyone" is the default. The list is the people on Now (not the wall tablet's own login) and the grown-ups who
  aren't on Now; hidden people are left out. A row starts with the name, and the room card shows it after the badge. Someone
  who is hidden or gone later shows as "Someone not on the dashboard" until you pick again. The daily summary to phones puts
  the first name after the chore ("Toilet (Robin)"); a chore for anyone has none. For someone listed by name only, the summary
  has just the letters a–z of the first name, so give them a person in Home Assistant if that loses one.
- **Who did it?** A chore for anyone, or your own, is marked done at once and counts for you (the signed-in kid, the grown-up
  who entered a PIN, or the person linked to your Home Assistant user). A tick on someone else's chore asks who did it, each
  time. **Someone else** (a guest, someone not listed) marks it done and counts for nobody. A login that isn't linked to a
  person counts a chore for anyone for nobody.
- **Photos** (optional): **Photo: how it should look** in the add and edit forms takes a picture from the camera or the
  library. The dashboard shrinks it to 300 KB or less and removes its hidden details (where it was taken, too) before it
  sends it. A row with a photo has a **Photo** button for everyone who sees the row, the view-only wall tablet and kids
  included. A new photo replaces the old one; archiving a chore deletes its photo.
- **On time in a row:** All chores and the report show a line per person, such as "Robin · 5 on time in a row". The rule, the
  same for everyone: chores done and credited to that person, newest first, on or before the due day. A late one starts it
  again at none, also when they were helping with someone else's overdue chore. Skip, Snooze, Restart and open chores change
  nothing; **Undo** takes the Done back. Chores done before v0.36 had only a name typed or taken from the login, so everyone
  starts at none.
- **Export and import** (Manage chores > **Import / Export**): **Export** downloads `house-chores-<date>.json` (chores, categories and who
  each is for; no history, photos or streaks). **Export with photos** puts each chore's photo in the file too: it gets them one
  at a time, and says how many are missing when one can't be got. **Import** reads such a file or a CSV, shows "12 chores: 9 new, 3 already there. 4 come with a
  photo" first, then adds the new ones (same name in the same place counts as already there, and it isn't touched, nor is its
  photo; a place is matched by id, then by name; a person by key, then by name). Each photo is drawn again before it is sent,
  so hidden details in a file someone else made never reach the database. It is for moving or seeding a list, not a backup:
  the database `/config/house_chores.db` is in HA's own backups. Limits: 500 chores, and 40 MB for a JSON file or 200 KB for a
  CSV. A file with more than 200 KB of photos can't be imported by v0.39 or older.
- **CSV import:** **CSV template** downloads a file with the header line only; fill in one chore per row and save it as CSV.
  The separator can be a comma, a semicolon or a tab; columns are found by name, in any order.

  | Column | Empty | What to write |
  |---|---|---|
  | **Chore** | the row is left out | the name, up to 100 characters |
  | Description | none | up to 500 characters |
  | **Category** | the row is left out | a category by name; a new name makes a new category |
  | Where | the whole house | "Whole house", a room, or a floor, by the name the dashboard shows; "Basement (whole floor)" is the floor |
  | Who | anyone | a first name or full name, or "Anyone". An unknown name comes in for anyone, and the preview says so |
  | **Every (days)** | the row is left out | a whole number of days |
  | Show early (days), Snooze (days) | 0 | whole numbers |
  | Fixed schedule (yes or no) | no | yes or no |
  | First due (YYYY-MM-DD) | today plus Every | 2026-10-02, or 2.10.2026 (day first). Dates with slashes work when one of them shows which number is the day |

  The **Chore**, **Category** and **Every** columns must be there. A row that can't be read is listed with its row number, and
  the rest still import.
- **Now** shows a chip when something is overdue or due today.
- **The wall tablet** is view only until a PIN (names, photos and streaks show without one). A grown-up's PIN unlocks
  everything here. A signed-in PIN kid gets the ticks (Done, with Undo) on their own chores and the ones for anyone, and their
  name is kept with what they did; no tick on someone else's chore, and no Snooze, Skip, Edit, Add or Manage.
- **Offline:** the dash asks the integration for the list every 30 seconds. If Home Assistant or the integration doesn't answer
  for 2 minutes (or the connection is down), the chores keep their last view with its age and the ticks are off. A quiet house
  is not offline.
- **Setting:** `choresHouseArea`, **Whole-house chores show in** (All chores → Manage chores; see Settings below).
- **Harness:** `?chores=` (see Development).

## Development

Built with Lit and TypeScript into one ES module, `dist/dash.js`.

```bash
npm install
npm run dev        # harness at http://127.0.0.1:5173/ with a mock Home Assistant
npm test           # unit tests (time zones, discovery, signing, the updater, TV & Movies) and the docs checks
npm run test:ui    # about 1600 interaction checks in Chromium, four blocks at a time (needs `npm run dev` running and a build; fixtures/ is optional)
npm run shots      # [scale] [--house] [--workers N] [--only text]: screenshots to shots/, four at a time, on the made-up house (needs `npm run dev`); --only keeps the shots with that text in their name
npm run build      # dist/dash.js + dist/loader.js, then the size report
npm run size       # size, gzip, what takes the space, change since the latest release
npm run art-presets -- --all  # check each art style finds enough public-domain images
npm run fonts      # re-subset fonts/*.woff2 into src/assets/fonts (Latin ranges in src/font-ranges.ts)
npm run package    # deploy/family_dash.yaml from house.config.json, plus the updater files in dist/
npm run release -- v0.3.0  # check, tag, wait for the build, sign (DEPLOY.md → Publishing a release)
npm run sign -- v0.3.0   # sign a release with your passphrase (DEPLOY.md → Publishing a release)
node scripts/audit.mjs   # security advisories: one in shipped code fails, one in a build tool warns (the PR check runs it)
```

The harness reads a snapshot of your own HA from `fixtures/` (`states.json`, `registry.json`, calendars and
forecasts). It's never committed. Without one, the harness and `npm run test:ui` use `fixtures.sample/`, a small
made-up house that is committed. The dev server picks one set of files, never a mix, and prints which at start.
`DASH_FIXTURES=sample npm run dev` serves the made-up house even when `fixtures/` is there; `DASH_FIXTURES=house`
needs `fixtures/` and stops with a message when it is missing. This README has no screenshots: the harness can
show your own private snapshot, so screenshots aren't committed.
A request header, `x-dash-fixtures: sample` or `house`, picks the set for that request. It wins over `DASH_FIXTURES`
(an empty header counts as none, any other value gets a 400, and `house` without `fixtures/` gets a 404). `npm run shots`
sends it on every page: it shows the made-up house by default, and `-- --house` shows your own snapshot, so save those
PNGs only in your private repo. `npm run test:ui -- --house` or `-- --sample` sends it on every page too, so one dev
server can run both sets at once; with neither, test:ui takes what the server serves.

Your own `house.config.json` shows in the harness only with a snapshot in `fixtures/`: the dev server hands it out as
`/fixtures/house.config.json` with the house set only, and refuses it (and `deploy/family_dash.yaml`) at any other path.
Without a snapshot the harness uses `house.example.json`.

`npm run test:ui` runs every numbered block even when one crashes, then prints the FAIL lines and one summary
line: `test:ui: <n> pass, <m> fail, <k> blocks crashed` (exit code 1 when anything failed). A line before it says
which fixtures it ran on, how many workers and how long it took. It runs on the sample
house (`?house=sample`) with a frozen daytime clock, so it works on any snapshot and needs no `house.config.json`.
It starts Chromium with full font hinting, so text is as wide as in the PR check on GitHub.
It runs four blocks at a time, each in its own browser context, and prints in block order. A long block runs as
several parts side by side (`export const parts`; each section starts `if (part(n))`), and the longest jobs start first, by the
seconds in `scripts/ui/times.json`. A check waits for what it
reads, not for a fixed time. A full run takes about 4 minutes. Needs `npm run dev` and a build (`npm run build`) first;
no `fixtures/` needed.
The checks live one per file in `scripts/ui/blocks/`, run in name order, and share `scripts/ui/helpers.mjs`: to change
a check, read the helpers and its block file only (`scripts/ui/blocks/03-….mjs` runs with `-- --only 3`).
Options: `-- --only 44` (one block by number), `-- --only 41,52` (several, side by side), `-- --only 51/2` (one part) or
`-- --only preview` (blocks whose title has the word), `-- --shard 1/3` (one of three even shares), `-- --save-times` (update `times.json`),
`-- --list` (print the block titles, no browser), `-- --verbose` (print the PASS lines too),
`-- --workers N` (blocks at a time; `--workers 1` runs them one by one), `-- --house` or `-- --sample` (which fixtures).

Every pull request into `main` runs the PR check (`.github/workflows/checks.yml`): `npm test`, `npm run build`,
`node scripts/audit.mjs` and `npm run test:ui`
on `fixtures.sample/`, spread over three machines. The job **test, build, test:ui** gives the one result for all of them; the FAIL lines are
in the jobs **test:ui 1** to **test:ui 3**. Read it on the pull request instead of running test:ui by hand. A push to `main` runs the same,
unless it merges a pull request that passed with the very same files: then those results stand and the jobs are skipped.

Before each release, follow the [release checklist](DEPLOY.md#release-checklist): it includes updating this README
and DEPLOY.md for every user-visible change. `npm test` checks the version, the restart note in the CHANGELOG, the restart
files' marker and the commit the installer lines pin.

Harness URL options: `?user=kiosk` (`?user=kioskadmin`: the kid-safe login, and an admin), `?now=<ISO>`, `?tz=<zone>` (default GMT), `?sun=up|down`, `?house=sample`
(made-up house settings, no `house.config.json`), `?sample=1` (two made-up calendars, Family and Chores, with sample events),
`?calfeat=7` (the made-up Family calendar can edit), `?rain=1` (sample rain; `&rainunit=in`), `?cams=webrtc|hls|mjpeg|snapshot` (camera live view, fake test pattern), `?playing=1` (sample media on the first TV and the first speaker), `?view=rooms|climate|calendar|security|media`, `?update=v9.9.9`
(an update is offered; `none`: no update sensor), `?sidebar=hidden` (HA's sidebar hidden: shows Exit), `?air=1` (sample air quality in the first area that has a light), `?busy=1` (that room with more
controls than its card shows), `?served=v9.9.9` (a newer install on the server), `?appliances=1` (sample appliances),
`?pins=1` (an adult already has a PIN), `?kids=1|setup|login` (kid PINs: `1`, the first two adults plus Kai and Noor by name only, both PIN kids, Kai's limit PG-13 and PIN 1470, Noor's G and no PIN; `setup`, the same people with no PIN kid yet; `login`, the second adult, who has a login, is a PIN kid with PIN 1470; saved as house settings once per browser context), `&kid=1` (start signed in as the first PIN kid; `window.dash.kid(i)` later), `?oldloader=1` (an install from before the caching loader), `?chores=old` (House chores from before v0.31.1), `?adult=1|2` (start in adult mode as the first or second adult), `?setadults=0` (no settings adults), `?adultms=2000` (adult mode ends sooner), `&haskai=1|login` (Home Assistant also has a made-up `person.kai_example`, "Kai Example"; `login`: with a login), `?ownlists=1` (the kid-safe tablet's login has its own People list, the first person only, and hide list, one light), `?scenes=N&lights=N` (Now keeps the first N scenes and N lights of the made-up house, up to 5 and 9; a few counts used to freeze the wall tablet), `?hidecal=1` (the house settings hide the made-up Family calendar; they arrive after the first events load, as on a real tablet; use with `?sample=1`), `?hidelist=1` (the house settings name two calendars, two scenes and two lights of the made-up house, and the stored settings hide one of each, plus a room, a pattern and an entity that is gone; implies `?sample=1`),
`?cut=disconnected|offline` (half a second after the page opens, Home Assistant disconnects or the screen goes offline), `?climates=N` (N made-up thermostats, up to 12),
`?config=0` (no house settings: pure discovery), `?rooms=0` (no registries, as on
older HA), `?art=1|fail|real` (art mode with fake panels; the provider offline; the real museums, `&artsrc=auto|cma|aic|met`),
`?intl=1` (non-Latin names), `?people=4` (that many invented people), `&names=long` (with `?people=N`: invented long names in the header), `?hidefam=1` (two people with logins and an unlocked front door; the house settings hide the second person and the lock), `?addperson=1|yaml|away` (the People list has only the first of them, so the second and a made-up person without a login can be added; `yaml`: and YAML `adults` names the first only; `away`: YAML `adults` names the first two, so the second is a grown-up not on the list), `?sysdata=0` (no HA system data: read-only settings), `?tv=on|unavailable|offon` (the first TV, "Sample TV"),
`?batteries=long` (long battery names), `?noadults=1` (nobody has a login), `?nologin=1` (the last person has no login), `?pinsfail=1` (the PIN record can't be read),
`?user=tablet` (a tablet user linked to the kid-safe person), `?checkto=v9.9.9` / `?checkfail=1` (Settings → Updates → Check now).

Updates and restarts (I-063): `?update_ok=1` (Hold to update succeeds; without it the signature check fails), `&update_ha=1` (and Home Assistant's files then wait for a restart),
`?update_ok=lost` (the connection drops during the install),
`?hafiles=old|restart|other` (an updater from before v0.34.0; installed files waiting for a restart; files that don't match and that a restart wouldn't change),
`&checkcfg=fail|fail2|lost` (the configuration check says no until the update is undone; always; the connection drops during it),
`&restartha=refuse|same|lost|never|drop` (Home Assistant refuses the restart; restarts with the same files; drops the connection before it answers; goes down and stays down; the
connection drops, nothing restarts and the call returns as if it had worked),
`&undo=fail` (the updater can't undo). `window.dash.socket(false|true)` drops the connection; `window.dash.haRestart()` restarts Home Assistant from elsewhere.

First install from Settings (I-078): `?addparts=1` (a house with neither TV & Movies nor House chores, in the named-package layout of Getting started; `?addparts=folder` and `?addparts=other` are the other layouts; without the flag the updater answers as v0.41.0's does), `&partsyaml=1` (the line and keys are there; `window.dash.partsYaml(line, keys)` sets them later), `&partsfail=<exit code>|lost|refuse` (the add fails with that code, the connection drops, or Home Assistant refuses the call), `&partsstatus=fail` (`status` fails; `window.dash.partsStatus(true)` brings it back). What was added is kept like Home Assistant's files, and `&checkcfg=`, `&restartha=` and `window.dash.socket()` work with it.

House chores (a made-up integration, `src/dev/chores-mock.ts`): `?chores=1` (about 20 sample chores across every bucket and place), `?chores=empty` (the integration, no chores), `?chores=offline` (the connection drops after the first view), `?chores=many` (80 chores, for scrolling and the report), `?chores=people` (some chores belong to the first two people with logins, and to Kai with `&kids=1`; streaks of 5, 0 and 12; one chore has a made-up photo), `?chores=v40` (like `people`, House chores from before v0.41: no Link), `?chores=v35` (House chores from before v0.36: no people, photos or streaks), `?chores=0` (no integration installed). Without the flag the harness has no integration. `&areaicons=1` gives most made-up rooms an icon (one has none) and adds a stand-in for Home Assistant's `ha-icon`, so Manage chores shows room icons.
`?me=1|2` makes the signed-in user the first or second person with a login (without it the user is linked to nobody).

TV & Movies (a made-up Sonarr and Radarr, `src/dev/arr-mock.ts`): `?arr=1|tv|mv|401|nourl|big` (both; one; a wrong key;
installed with no addresses; about 120 titles per tab for search and A–Z), `&arrstatus=401|down|selfsigned` (what Test finds; `selfsigned`: https addresses with a certificate Home Assistant doesn't trust),
`&arrold=1|019|021|023|029|031` (a package from before v0.19, v0.19.0 without the tag list, v0.21 without the Watching calls, v0.23 without the Delete calls, v0.29 without the Replace calls, or v0.31 without Undo), `&arrold=032` (a v0.32 package, without the unwatched-missing call), `&arrold=044` (a v0.44 package: every call, and the old self-signed switches, which any `&arrold=` has),
`&arrunwatched=1` (a movie and a show that Radarr and Sonarr don't watch, a watched show with one season off ("Not watching" chip), and an unwatched movie that has its file: "All here", under Watching off), `&arrunaired=1` (with `&arrunwatched=1`: one more unwatched show whose missing episodes have not aired), and under `?arr=1` Add's movie results carry trailer ids (two of three have a Preview), `&arrdel=1|fail|undofail` (Delete: a show and a movie are already tagged "delete"; `fail`: both Delete calls answer 500; `undofail`: as `1`, and both Undo calls answer 500), `&arrtwins=0` (no `_insecure` twins),
`&arrqueue=states` (with `?arr=1`: one paused, one stuck, one failed and one offline download), `&arrqueue=library` (with `?arr=1`: the made-up library's own titles are in the queue: Backyard Rangers, Harbor Lights S2 E4 and Clockwork Fox paused, Harbor Lights S2 E5 stuck, Planet Patrol S3 E3 and Sea of Lanterns can't add), `&arrdown=1|html|sonarr|radarr` (an outage, a proxy's sign-in page, or one app down from the start), `&arrreplace=fail` (both Replace calls answer 500), `&arrfast=1` (shorter waits),
`&preview=slow|error|offline|real` (a movie's Preview: a local stub, `src/dev/preview-stub.html`, that never answers, reports an error, a browser that is offline, or the real YouTube).
Under `?arr=1` the Sonarr queue carries a two-episode season pack (two rows, one download); Replace removes a queue item and, a second later, a Waiting copy appears. `window.__ARR__.down = 'sonarr'|'radarr'|'1'` takes one app or both down; `window.__ARR__.queue` holds the two queue lists.
Watching, Missing only and the order are kept per tab in localStorage under `family-dash-library`; delete the key to start again. `window.__ARR__.hold = 'series'|'movies'|'episodes'` holds the next such call until `window.__ARR__.release()`.

## Where things live

- `src/panel.ts`: the shell and the state (the panel). `src/screens/`: one code file and one CSS file per screen (`<screen>.ts` and `<screen>.css.ts`; `media-arr.ts` is Sonarr and Radarr; `shared.ts` holds what screens share). `src/kiosk-guard.ts` opens and closes HA's sidebar for Exit. `src/discover.ts` finds the house's devices from HA's
  registries (`hass.entities`, `devices`, `areas`, `floors`). `src/model.ts` turns HA state into what the
  views show.
- `src/styles.ts`: the tokens for both grades, the shared parts (one card, one control shape) and the phone and tablet rules; each screen's own rules sit in its `src/screens/<screen>.css.ts`.
- `src/config.ts`: the settings and their defaults (all optional, see below). **`house.config.json`** holds this
  house's settings. They reach the panel through `panel_custom`'s `config:`, so `dash.js` carries no house data
  (files under `/local/` are public).
- `src/arr.ts`: TV & Movies (Sonarr and Radarr through fixed rest_commands): the calls, the library, search and A–Z,
  adding. `scripts/arr-package.mjs` writes `deploy/family_dash_arr.yaml`.
- `src/parts.ts`: what Settings shows while TV & Movies or House chores isn't set up, and what each answer of an add says (pure);
  `src/screens/settings-parts.ts` renders it and makes the calls.
- `src/fit.ts`: how many rows of scenes and lights Now keeps on the wall tablet (pure: panel.ts measures and calls it).
- `src/preview.ts`, `src/show-preview.ts`: a movie's Preview (the trailer's URL, the button's state, the PIN rule, the player's messages; and the window).
- `src/settings.ts`: the settings saved from the ⚙ sheet (house and tablet layers), checked field by field.
- `src/dev/`: the dev harness (`harness.ts`, a mock Home Assistant) and `arr-mock.ts` (a made-up Sonarr and Radarr).
- `install.sh`, `deploy/update.py`, `deploy/family_dash_updater.yaml`: the installer and signed updates.
  `src/updater.ts` decides what Hold to update and Hold to restart do (pure). `scripts/ha-files.mjs` collects what a
  release puts in Home Assistant (`ha-files.json`) and writes the restart files' marker (`deploy/ha.hash`).
  `scripts/sign.mjs` checks and signs releases; `scripts/release.mjs` runs a release (`npm run release`).
- `DEPLOY.md`: installing on Home Assistant, publishing releases, the wall tablet.
- `house.example.json`: example settings. Copy it to `house.config.json`, which git ignores, so your house's
  details never reach the repo.

## Settings

With no settings at all, the panel discovers everything and works in any Home Assistant (2024.4 or newer for
Rooms). Settings only override what discovery can't know. Most can also be changed on the dashboard (⚙), which
layers on top of these: defaults ← YAML ← house (admins, for every screen) ← tablet login. Who is kid-safe,
who is an adult, `settingsAdults` and `updateSensor` are YAML only. Which kids have a PIN (`pinKids`) and each kid's
own limit (`arr.limits`) can be saved for the house by an admin, never by the tablet.

| Key | Unset (discovered) | Set |
|---|---|---|
| `people` | every `person.*` except kid-safe users | the family in order; kids can be listed by name with no entity. Admins can add people in Settings → People → **Add a person** |
| `kidSafeUsers` | none | HA user names that get the kid-safe profile and night clock |
| `adults` | the people above who have an HA user, except kid-safe users, PIN kids and removed PIN kids | who can unlock with a PIN (`person.*` ids). Someone named here is a grown-up even if `pinKids` names them too. A hidden person is never one |
| `pinKids` | none | older kids who sign in with their own PIN: `person.*` ids, or `name:kai` for someone listed by name only (lower case, anything but a–z and 0–9 as `-`). Set in Settings → People |
| `settingsAdults` | everyone in `adults` | whose PIN lets them change settings on the kid-safe tablet (`person.*` ids) |
| `kids` | `{ "limit": 2, "find": true, "unrated": false }` | TV & Movies on the kid-safe tablet: `limit` 0 (nothing) … 4 (anything), 2 = PG · TV-PG; `find`: kids can start Find missing; `unrated`: kids can add unrated titles |
| `art` | off | `{ "enabled": true, "idleMinutes": 10, "rate": "daily", "source": "auto", "style": "landscapes", "fit": "contain", "clock": true, "details": true, "allScreens": false }` (`style`: a preset id such as `landscapes`, `japanese-prints`, `winter`, or `surprise`, or `custom:your words`; `fit`: `contain` or `cover`; `rate`: `hourly`, `daily`, `weekly` or a number of hours; `source`: `auto` (default), `cma` (Cleveland), `aic` (Chicago) or `met`) |
| `calendars` | every `calendar.*`; garbage/recycling calendars become reminders | which calendars, with label, colour, `chore` |
| `lights` | lights that are in a room and online | the Lights card on Now (ids, in order) |
| `scenes`, `climate`, `cameras`, `media`, `leaks` | all, ordered by floor and room | which ones, in order |
| `frontDoor` | the first lock, plus its device's door and jam sensors | `{ lock, contact, jammed, battery }`. When `hide` matches the lock named here, there is no door card and no door alert, and no other lock takes its place. Unset, a hidden lock is passed over and the next one is the front door |
| `weather` | the first `weather.*` | an entity id |
| `names` | HA's names in sentence case; room names dropped inside rooms ("Lamp") | `{ "entity_or_area_id": "Name" }` |
| `hide` | entities HA hides, plus config and diagnostic entities | ids, area ids or patterns like `media_player.*_group`. Wins over every list, also lists you name; a hidden leak sensor raises no Water detected alert. Also people (`person.*` ids, from the YAML or the house settings only) and the front door’s lock |
| `night`, `grownUpSeconds`, `lowBattery` | 21–6 h after 3 idle min; 120 s; 40 % | numbers (`grownUpSeconds`: adult mode ends after this long without a touch) |
| `appliances` | devices that look like appliances (by name, model and integration) | `[{ "device": "…", "kind": "dryer", "name": "Dryer" }]` to add or rename one (`entity` works in place of `device`); `hide` takes a device id |
| `fridgeDoorMinutes`, `cooktopAlertMinutes` | 2; 120 | when an open fridge door or an oven left on raises an alert |
| `choresHouseArea` | an area named General, Everywhere or Whole house if there is one, else a Whole house card on the first floor | **Whole-house chores show in**: an area id, or `none` for the Whole house card. House layer only: admins set it in All chores → Manage chores |
| `updateSensor` | `sensor.family_dash_latest` | the sensor holding the newest signed release |

List entries can be plain ids or `{ "entity": "…", "name": "…" }`.

`arr` (TV & Movies: the quality profiles and default, folders, the default person, each PIN kid's `limits`, tag names and modes, and `preview`: Movie previews, on
unless set to false) is **house-only**: admins set it in ⚙ Settings → Movies & TV. It's never read from the YAML or the tablet layer.

## Design rules

- Mostly neutral colours. Lamp amber is the one accent and means "on"; red means "needs a grown-up".
- **Switzer** sets every number (its digits share one width, so nothing jitters). **General Sans**
  sets words only (greetings, headings).
- Taps: 56px on the tablet, 48px on phones, high and wide. Smaller: the A–Z strip's letters, the version number and, on the wall tablet, Now's agenda rows (50px) and **Today** (48px). Text contrast: 7:1 for reading, 4.5:1 for labels.
- Motion: cards lift 2px, buttons press, and one entrance on load. Nothing moves on scroll, and
  everything rests under reduced motion.
