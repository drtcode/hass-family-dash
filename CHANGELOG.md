# Changelog

## v0.45.0
- **Changed:** only an admin can turn on **Accept self-signed certificate** for Sonarr and Radarr now. If it was on, an admin ticks it again in **Settings → Movies & TV** before the restart. Until then TV and Movies don’t load after it.
- **Hold to restart after this update** (TV & Movies and House chores changed). **No need to run `--arr` again.**
- House chores saves a copy of its database before it upgrades it.
- **Fixed:** wrong PIN tries made while disconnected count. A thermostat shows its real target when the connection drops. Now keeps the same scenes and lights after adult mode ends. Adding someone back in People keeps their name and colour.

## v0.44.0
- **Changed:** when the screen is offline or Home Assistant is disconnected, a line at the top of every screen and open sheet says so, and every control that changes something is off and dimmed. It keeps the state it had. Looking around still works.
- **Changed:** on the wall tablet, **Today** shows fewer events when the left column doesn’t fit, and says how many more.
- A show’s or movie’s page says how old its list is, such as a **Paused** from an hour ago.
- **Fixed:** on a phone, Climate no longer prints text over text. Long notice titles stay inside their chips. In **Manage chores** on a phone, the chore’s name stays in view as you scroll.
- **Fixed:** people keep their colour when you move someone. An old **People** sheet no longer undoes a link or a removal made on another screen.
- **Fixed:** a tablet with its own names says so, and its button returns the names with the hide list.
- **Hold to reset** now says that it ends the kid PINs given in Settings.
- **No need to run `--arr` again.**

## v0.43.1
- **Changed:** **Manage chores** has one **Import / Export** menu: **Export**, **Export with photos**, **CSV template** and **Import**.
- **Changed:** in **Manage chores > Categories**, you pick a category’s icon from a grid of icons. Each category fits on one line on a phone.
- **Changed:** in **Settings → People**, **⋮** is furthest right and opens a menu.
- **Changed:** a chore that isn’t showing yet reads “Shows Tue, Dec 29; due Tue, Dec 29”.
- **Fixed:** the new category row lines up, and its button says **+ Add**.
- **No need to run `--arr` again.**

## v0.43.0
- **Changed:** only an admin can change the Sonarr and Radarr addresses now. After the restart, open **Settings → Movies & TV**, check each address and tap **Save**. The TV and Movies tabs are hidden for the family until then.
- **Hold to restart after this update** (TV & Movies changed). **No need to run `--arr` again.**
- **Fixed:** after an install from Settings, a failed check shows **Check again**, and “Home Assistant isn’t back yet” shows even when Settings is closed. The installer’s last line says when a newer version is already installed.
- For the maintainer: two timing-dependent checks no longer fail on a busy machine, and a build tool’s security advisories are cleared.

## v0.42.0
- **Install TV & Movies or House chores from Settings:** in a house without them, an admin holds **Hold to install**. For TV & Movies, Settings then shows the line and the two keys to add by hand, each with **Copy**. Then **Hold to restart**. It needs a signed release installed.
- **Changed:** a new house can install while the newest release waits for its signature. The installer takes the latest signed one and says so.
- **No need to run `--arr` again.**
- For the maintainer: the signing change list warns when a tag was moved, and every pull request now checks for security advisories in what the dashboard ships.

## v0.41.0
- **Link someone to their Home Assistant person:** in **Settings → People**, tap **⋮** on someone listed by name only, then **Link to Home Assistant**. Their kid PIN, limit, folders, chores and streak move with them.
- **Hide someone listed by name only**, under the same **⋮**.
- **Changed:** **⋮** on any person’s row has **Remove**. They go when you press **Save**, and **Put back** undoes it before then. Removing someone turns their kid PIN off.
- A tablet with its own People or hide list says so, with a button that returns just that list to the house’s.
- **Hold to restart after this update** (House chores changed). Linking someone who has chores or a streak works after that restart; everything else works before it.
- **No need to run `--arr` again.**

## v0.40.0
- **Changed:** **Manage chores** is a narrower table. The room shows as its icon and two letters, the category as its icon, and **Who** as the person’s initial in their colour (a group for anyone). **Edit** is a pencil. **Save** and **Cancel** sit under the changed row. Long names wrap, so none is cut off.
- **Changed:** **All chores** has a **Who** filter: everyone’s chores, one person’s, or the ones for anyone. It starts on your own when the dashboard knows who you are (your login, or your PIN). The wall tablet with nobody signed in shows everyone’s.
- **Photos move with the chores:** **Export with photos** includes them, and **Import chores** brings them back.
- **Fixed:** on a phone, category names in **Manage chores** are no longer cut off.
- **The daily summary says who:** “Toilet (Robin)”.
- **Hold to restart after this update** (House chores changed). The name in the summary shows after that restart.
- **No need to run `--arr` again.**

## v0.39.0
- **Changed:** while this screen is offline or Home Assistant is disconnected, every hold is off, such as **Hold to unlock** or **Hold to delete**, and so are the **Delete** and **Replace** buttons that open one. **Exit** stays on.
- **An old TV or movie list says so:** with the screen offline or Home Assistant disconnected, it says why and from what time.
- **Changed:** a **Can’t add** download has a **Replace** button.
- **Fixed:** a download that failed with nothing left to download says **Failed**, where it said **Adding…**.
- **Changed:** on a phone, narrow buttons are at least 48 px wide, **Settings** in the tab bar too.
- **Changed:** on the wall tablet, smaller buttons and rows are now 56 px high and wide or have a bigger tap area. **Today** and Now’s agenda rows stay a little smaller. Settings, Climate and the Calendar are a little longer.
- **Fixed:** long names no longer touch in the wall tablet’s header.
- **Fixed:** long light names no longer push Now off the wall tablet, and a long name no longer makes the Folders table scroll sideways.
- **No need to run `--arr` again.**

## v0.38.0
- **Posters say what a download is doing:** a poster, an episode and a movie's page say **Paused**, **Stuck**, **Failed**, **Offline** or **Waiting**, the same word as the Downloading card.
- **A download that can't be added says so:** **Can’t add**, where it said **Adding…**. A grown-up looks in Sonarr or Radarr.
- **Changed:** the poster of a show Sonarr isn't watching says how many aired episodes are missing, such as **6 missing**, where it said **Not watching**.
- **Fixed:** a release that waits for its signature no longer hides the signed one before it.
- **Changed:** on a phone, buttons are 48 px high. Some are a little taller and some a little shorter than before.
- **Changed:** on the wall tablet, **PINs** and **Lock** in the amber bar are easier to hit, and **Hold to reset** is taller.
- **Hold to restart**, **Hold to update** and **Hold to reset** now look like buttons. **Hold to update** is no longer cut off on the wall tablet.
- **Fixed:** two long names no longer touch in the phone header.
- **Hold to restart after this update** (the update check changed).
- **No need to run `--arr` again.**

## v0.37.0
- **Downloads say what they're doing:** a download that isn't moving says **Paused**, **Stuck**, **Failed**, **Offline** or **Waiting**, and the card counts each. It no longer calls them all "Waiting".
- **Changed:** **N marked for delete** sits below **Find all missing**.
- **Changed:** on an admin login, **What kids can do** is now part of **Folders**: the **Family** row holds the limit, with the two checkboxes under the table. One **Save** at the end of Movies & TV saves them all.
- **Changed:** tags nobody has named are closed under **Hidden tags** in **Tags on Add**.
- **Fixed:** removing a kid PIN, or **Hold to reset** in Settings, also closes PIN setup that is open for one person.
- **Fixed:** reloading the tablet no longer gives PIN setup another 10 minutes.
- **Changed:** **PINs** is now part of **People**: each person's row says what they are and has a key button. A grown-up's key asks **Set PIN** or **Make kid PIN**, and **Remove PIN** on a kid's row is a hold.
- **No need to run `--arr` again.**

## v0.36.1
- **Reload a screen:** tap the version number, bottom right. It fetches the dashboard again, past the browser's cache.
- **Changed:** a screen running an old cached `loader.js` now says so, instead of asking you to run the installer.
- **No need to run `--arr` again.**

## v0.36.0
- **Chores can belong to someone:** a grown-up picks **Who** when adding or editing a chore, or in Manage chores. A tick on someone else's chore asks **Who did it?**
- **Photos on chores:** add a picture of how it should look. **Photo** on the chore's row shows it, on the wall tablet too.
- **On time in a row:** All chores and the chore report count each person's chores done on time in a row. A late one starts again at none. Everyone starts at none.
- **Import chores from a spreadsheet:** Manage chores has a blank **CSV template**, and **Import chores** takes the filled-in CSV.
- **Changed:** a signed-in kid no longer has a tick on a chore that belongs to someone else.
- **Changed:** when a chore is ticked and the dashboard knows who did it, the report shows that person's first name, on phones too.
- **Hold to restart after this update** (House chores changed). Names, photos and streaks appear after that restart.
- **No need to run `--arr` again.**

## v0.35.0
- **Kids change their own PIN:** a signed-in kid taps **Change PIN** in the amber bar, then enters the current PIN and the new one twice. No grown-up needed.
- **Add a person from Settings:** ⚙ Settings → **People** → **Add a person** lists who in Home Assistant isn't on the list, and says what they will be before you save.
- **Fixed:** on the wall tablet and other wide screens, Security shows the door and the leak sensors beside the cameras again.
- **Fixed:** on a phone, the names at the top no longer run into the weather. When there isn't room, they go on a row of their own.
- **Changed:** **Hide** now works on people and the front door. A hidden person is off every screen and can't unlock the tablet. A hidden front door lock that your settings name (`frontDoor`) takes its card and alerts away. With no `frontDoor` set, the next lock becomes the front door. **Check ⚙ Settings → Names and hiding → Hidden now:** an entry that did nothing before (a person, the lock, the lock's room, or a pattern that matches one) starts to work with this update.
- **Changed:** only the house settings hide a person. Someone a tablet's own settings hid shows on it again, and their PIN works on it again: hide them from your phone.
- **Changed:** when a kid is signed in, Add (TV & Movies) starts on that kid. It no longer starts on the house default.
- **No need to run `--arr` again.**

## v0.34.0
- **Hold to update installs everything:** the dashboard and its files inside Home Assistant, TV & Movies and House chores included. A new release no longer needs the Terminal.
- **Hold to restart:** Home Assistant restarts only when you hold it, and it shows only when a release needs a restart. It stays until then. If Home Assistant finds a problem in its configuration after an update, the old files come back and you are told.
- **This once:** hold **Hold to update**, then **run the installer line one more time** (⚙ Settings → **Updates**). It restarts Home Assistant. After that, Hold to update does it all. The one line covers TV & Movies and House chores too.
- **Fixed:** with **Watching** off, **Missing only** lists a show only when an episode has aired and isn't here. Hold to restart (or the installer line) brings this.
- **Fixed:** a screen also reloads when an update is taken back, not only when a newer one arrives.
- **Changed:** Settings shows one installer line instead of three.
- **Changed:** on the wall tablet, the hold buttons on Now and in Notices are taller, so they are easier to hold.
- Docs, tests and build tools.

## v0.33.0
- **PIN for older kids:** pick them in ⚙ Settings → **PINs**, and each chooses their own PIN on the tablet. Signed in, a kid can add and preview up to their own rating limit and tick chores done (with Undo). Everything else stays grown-up only.
- **A limit for each kid:** ⚙ Settings → Movies & TV → **Folders** has **Add or preview up to**.
- **Easier PIN setup:** ⚙ Settings → **PINs** lists everyone, says what they are and why someone has no PIN, and **Set now** opens the tablet for just that person.
- **Installer line:** under **Updates** in Settings, the line to run is ready with a **Copy** button, and the one that needs a run is picked.
- **Changed:** **+N more** on Rooms cards is taller, easier to tap.
- **Changed:** the installer lines now name the exact release by its commit instead of its version number.
- **Changed:** tapping a name that has no PIN now says a grown-up can add one.
- **Fixed:** the hold to reset tablet PINs no longer cancels itself while PIN setup is open.
- **Fixed:** closing PIN setup, or opening it for one person, also stops a PIN pad that was already asking for a new PIN.
- **Fixed:** **Undo** on a chore message goes away once you may no longer do what it takes back, such as after **Lock**.
- **No need to run `--arr` again.**
- **Run the `--chores` installer line again** (only its version number changed, so it can wait).

## v0.32.0
- **Marked for delete:** Media > TV and Movies show **N marked for delete**. It lists what Delete hid, with **Undo** to bring a title back (a grown-up's PIN first on the kid-safe tablet). Nothing is deleted.
- **Fixed:** **Missing only** now follows the **Watching** switch. With Watching off it lists the titles that aren't watched and have something out that isn't here.
- **Changed:** TV and Movies each remember **To do first** or **A–Z** on this screen.
- **Changed:** when Find comes up empty because a switch hides the title, it says how many more there are and which switch.
- **Replace** is now on a show's or movie's page too, while it is downloading (hold to confirm; a grown-up's PIN first on the kid-safe tablet).
- **Fixed:** on the wall tablet, a short list in TV or Movies now starts right under the Find bar.
- **Run the `--arr` installer line again** (Undo needs a new call; until then the list shows without Undo).
- **Run the `--chores` installer line again** (only its version number changed, so it can wait).

## v0.31.1
- **Fixed:** chores no longer grey out after a couple of quiet minutes. The dash now asks the House chores integration for the list every 30 seconds, so only a real loss of connection turns the ticks off.
- **Fixed:** after Home Assistant restarts, a tablet that was left open now takes the new list at once instead of showing the old one. Importing or adding several chores stops if the PIN time ends. (This needs the `--chores` line below to be fully right; the dash still recovers without it.)
- **First due on:** a new chore can start on a day you pick, in the past (it starts overdue, tick it if it was done) or up to 10 years ahead. Left empty it is first due today plus its "every", as before.
- **Several places:** when adding a chore, tick as many rooms as you like (or floors, or the whole house) and one chore is made for each. They are independent copies.
- **Manage chores:** the table edits in place (name, category, place, every, show early, and **Next due** as a date picker that moves the open due day), and has **Export chores** and **Import chores** (a JSON file; it shows what it will add first).
- **Changed:** the dash may now be up to 512 KB (it was 480 KB).
- **Run the `--chores` installer line again** (the integration accepts a first due day). Until then First due on is ignored and new chores start at today plus "every".
- **No need to run `--arr` again.**

## v0.31.0
- **House chores in Rooms:** each room card shows its most urgent chore with a tick to mark it done.
- A room's sheet has a **Chores** side next to Controls: everything due there, with Done, Snooze, Skip and Edit. Done has an Undo for a few seconds.
- **All chores** and **Chore report** sit on their own bar under the floor tabs. The report shows what was done on time, what is late, what was skipped and who did it.
- Grown-ups add and edit chores in **Manage chores**. The wall tablet only shows chores until a grown-up's PIN unlocks it; the name of the grown-up is kept with what they did.
- Chores can belong to the whole house, a floor or a room. A chore due today or late shows on Now as one line.
- Needs the House chores integration. **Run the `--chores` installer line again** (the first time it installs the integration), then add House chores in Settings > Devices & services. Chores are kept in `/config/house_chores.db`, so Home Assistant backups include them.
- **Changed:** the dash may now be up to 480 KB (it was 450 KB).
- **No need to run `--arr` again.**

## v0.30.0
- Settings → Names and hiding lists everything that is hidden now, above Find, each with a Hide box. Untick one and press Save to bring it back.
- **Changed:** a hidden item now hides even where the settings name it: a named scene, light, calendar, thermostat, leak sensor, camera or media player that is hidden no longer shows. A hidden leak sensor raises no Water detected alert. A house that hid something and also named it will see it vanish.
- Settings → Calendars lists a hidden calendar too, with a muted **Hidden**, so saving Calendars no longer drops it.
- **Changed:** Rooms cards are a fifth shorter on the tablet: one row of controls, the rest under "+N more".
- **Changed:** on the tablet, a room with a wet leak sensor shows only the water warning and "+N more".
- **Changed:** Security's Water card is now called Leaks.
- **Search for it:** when Find in TV or Movies finds nothing, **Search for it** opens Add with your words already searched. **Clear** stays.
- **Changed:** Add (the header button, Search, each result's Add and **Search for it**) is off while Sonarr or Radarr isn't answering, or the screen is offline, and the Add sheet says why. It comes back by itself.
- **Changed:** TV and Movies each remember their own **Watching** and **Missing only** on this screen. They used to share one pair that started over on every reload.
- **Replace on downloads:** each row in **Downloading** has a **Replace** button (hold to confirm; a grown-up's PIN first on the kid-safe tablet). It drops that download, blocklists that copy and searches for another. Nothing in the library is deleted. A season pack goes as a whole.
- **Run the `--arr` installer line again** (new calls: drop one download and blocklist it, for Sonarr and Radarr). Until then the page has no Replace button.

## v0.29.0
- **Changed:** TV & Movies has a **Watching** switch beside **Missing only**. It starts on and shows only the shows and movies Sonarr or Radarr watches; turn it off to see only the ones they don't. Unwatched titles are hidden until you turn it off.
- **Preview on Add:** each movie in Add's search results has a **Preview** button, before **Add**, that plays its trailer (a grown-up's PIN first above the kids' limit, as on the movie's page).
- **Changed:** a movie's page and Add's results show no Preview button when the movie has no trailer or the house is offline. They used to say **No preview** and **Preview offline**.
- **Docs and tests:** `npm test` now fails when a screen imports the panel at runtime, and when a `build/vX.Y.Z` branch's `package.json` or CHANGELOG isn't vX.Y.Z.
- **No need to run `--arr` again.**

## v0.28.0
- **Fixed:** the wall tablet's Now screen no longer freezes with some numbers of scenes and lights.
- **Fixed:** a calendar hidden in Settings (Names and hiding) no longer shows on Now.
- **Fixed:** TV & Movies says **Not watching** on a show or movie that Sonarr or Radarr isn't watching and that isn't all there; it said **All here**.
- **Docs and tests:** two interaction checks that failed at random (adult mode ending when idle) now wait for page time properly.
- **No need to run `--arr` again.**

## v0.27.0
- **Docs and tests:** nothing changes on the screen: the dashboard's code is reorganised by screen (one code file and one CSS file each), so later changes land faster.
- **No need to run `--arr` again.**

## v0.26.0
- **Docs and tests:** the interaction checks live in one file per block (scripts/ui/blocks/), with the shared helpers in scripts/ui/helpers.mjs, so a change reads one block instead of one huge file; the PR check also runs on every push to main; `npm run shots` runs four at a time on the made-up house (`--house` for your own snapshot, `--workers N` for how many at once). The dashboard itself is unchanged.
- **No need to run `--arr` again.**

## v0.25.0
- **Docs and tests:** the interaction checks run four at a time and wait for what they check, not a fixed time; without a house snapshot they use a made-up house; every pull request runs the tests, the build and the interaction checks.
- **Docs and tests:** the dev server's tool (vite) is upgraded from 6.0.7 to 6.4.6, which closes a hole that let other websites read files from the computer running the dev server. The dashboard itself is unchanged.
- **No need to run `--arr` again.**

## v0.24.0
- **Delete on a show or movie.** At the bottom of its page, under Find missing, **Delete** asks once ("It leaves the dashboard now. A grown-up removes it for good later."), then you hold **Hold to delete**. The title tags itself **delete** in Sonarr or Radarr and disappears from the dashboard: the lists, the counts, search, Downloading, the missing total and Add's results. Nothing is ever deleted; a grown-up removes it for good in Sonarr or Radarr, and anything tagged **delete** there hides too. On the kid-safe tablet Delete shows a 🔒 and asks for a grown-up's PIN first. Delete is off while Sonarr or Radarr can't be reached.
- **Docs and tests:** the test house uses made-up names; test:ui runs on any snapshot and ends with a pass/fail count.
- **Run the `--arr` installer line again** (new calls: make the "delete" tag, tag one show or movie). Until then the page has no Delete.

## v0.23.0
- **Preview on a movie's page.** It plays the movie's trailer in a big window over the page; close it, or let it finish, to get back. Without a trailer the button says **No preview**; with no connection, **Preview offline**. On the kid-safe tablet, a movie above the kids' limit asks for a grown-up's PIN first, as Add does. Trailers come from YouTube; Settings → Movies & TV → **Movie previews** turns them off.
- **Changed:** the kids' settings now read **Kids can add or preview up to** and **Kids can add or preview unrated**.
- **No need to run `--arr` again.**

## v0.22.0
- **A show's page, redone.** The poster, the title, when it airs (**Sundays at 7 pm**, **Next: Sun 7 pm**, **Back Mar 4**, **Ended**), whose folder it's in (**In Mia's folder** / **In the family folder**) and its tags. Then **Quality**, the seasons with what's missing, and **Find missing**. Only the seasons scroll; the page has its own close.
- **Watching:** a **Watching / Not watching** switch on each season, and on each movie. A season's switch works like Sonarr's own: the season and every episode in it, so turning it off takes its missing episodes off the list (and **Find missing** stops looking for them). A show that's off in Sonarr says so and has no switches. On the kid-safe tablet the switch asks for a grown-up's PIN.
- **Changed:** on a show's page the 🔒 shows only on the quality tiers other than the current one.
- **Changed:** Settings → Movies & TV's installer reminder now reads "To get the latest TV & Movies features, run the installer line again".
- **Run the `--arr` installer line again** (new calls: a season's flag, its episodes, a movie's flag). Until then the page works without the switches.

## v0.21.0
- **Find a title fast** (TV and Movies): a **Find in TV / Find in Movies** box above the posters filters as you type (every word; accents and case don't matter). **To do first · A–Z** sorts, and with 20 or more titles an **A–Z strip** runs down the side: tap a letter, or drag along it (a big letter shows where you are).
- **Changed: Add's choices are per result.** The Add sheet is now just the search and its results; **Add** on a result opens its choices beside it (a bottom sheet on a phone): **For**, the episodes (or when, for a movie), **SD | HD | 4K**, tags, then **Cancel** / **Add**.
- **Changed:** Add remembers your last picks for the next result while the sheet stays open. Opened again from Media, it starts from the house defaults.
- **Changed:** on the kid-safe tablet a kid can pick another quality on Add (it shows 🔒); **Add** then asks for a grown-up's PIN, every time.
- **Changed:** **Missing only** moved from the header to the bar above the posters, beside the search.
- An adult mode that ran out isn't brought back by the next touch.
- **Docs:** README has a TV & Movies section and every harness flag; DEPLOY has **Where settings are stored**, a **Release checklist**, and the full "Know the limit" lists. `npm test` now checks the version and the `--arr` note.
- **No need to run `--arr` again.**

## v0.20.0
- **Refresh:** a ↻ button next to **Add** on TV and Movies reads Sonarr/Radarr again.
- **After an add** the list reloads by itself (right away, then at 3 s and 10 s), so the new show or movie appears.
- **Tag modes:** each named tag (Settings → Movies & TV → **Tags on Add**) is **Optional · Pre-selected · Always**. Optional is a chip that starts off; Pre-selected starts on; Always has no chip and is always sent. A tag deleted in Sonarr/Radarr is never sent.
- **SD:** the Quality settings are now a table, **4K · HD · SD** × Sonarr · Radarr, with **Make default / ✓ Default** like Folders. SD and 4K show *Not offered* until picked. Add and a show's page list only the tiers that app has; if the default isn't there, it uses the nearest.
- **Addresses:** each Sonarr/Radarr address is one line: address · Save · Test, with the result beneath.
- Your tag names, profiles and default carry over. **No need to run `--arr` again.**

## v0.19.2
- **Add: the "For" bar matches the design.** **🏠 Family** (the shared folder) then each person's avatar. The picked one goes dark.
- **Settings → Folders** matches too: each row shows the person's avatar, the columns say TV and movies, and **Make default** / **✓ Default** picks who's preselected on Add.
- "Everyone" is now called **Family**. Nothing to re-run; your folders and default stay.

## v0.19.1
- **Add: who it's for.** A bar of **Everyone** (now **Family**) and each person on the dashboard. Each person can have their own Sonarr and Radarr folder (Settings → Movies & TV → **Folders**); anyone without one uses Everyone's. The default picked when Add opens is set there too.
- **Add: tags.** Give Sonarr/Radarr tags a friendly name in Settings → Movies & TV → **Tags on Add** (say `autostart` → "Auto Download"). Named tags show as chips on Add; unnamed ones stay hidden.
- Kids can pick a person and tags; only the rating limit asks for a grown-up.
- **Run the `--arr` installer line again** (new: the tag list, and tags on add). Until then, folders work and tags don't show.

## v0.19.0
- **Add shows and movies** (TV & Movies): **Add a show** / **Add a movie** on the right of Media. Search, then **Add**. Each result shows its rating, and what you already have says **In library**. Pick **First season · New episodes · Every episode** for a show, or **When it's out · Right away** for a movie.
- **Kids' limits:** Settings → Movies & TV → *What kids can do*. On the kid-safe tablet, anything above the limit (PG · TV-PG by default), and anything unrated, shows **🔒 Grown-up**: a grown-up's PIN, then it's added. *Kids can find missing* can be turned off the same way.
- **HD | 4K:** pick which Sonarr/Radarr profiles mean HD and 4K (and the default, and the library folder) in Settings. Then switch a show or movie between them on its page. Locked on the kid-safe tablet.
- **When Sonarr or Radarr is down,** Media says so (with **Try again**) instead of "Nothing here yet", keeps showing what it last had, and Now gets a notice until it's back. A sign-in page from a proxy counts as down, not as an empty library.
- A show's page lists the newest season first, with what's coming up on top.
- Settings: **Movies & TV** now comes after Calendars.
- **Run the `--arr` installer line again** to get the new calls (Settings → Movies & TV shows it). Your addresses, keys and switches stay.

## v0.18.1
- **TV & Movies with a self-signed certificate:** Settings → Movies & TV has an **Accept self-signed certificate** switch for each app. Test now says **Certificate not trusted** when that's the problem. The switch is kept in HA, so it applies to every screen.
- **Run the `--arr` installer line again** to get the new package (Settings → Movies & TV shows it when your Sonarr/Radarr address is https). Your addresses and keys stay as they are.

## v0.18.0
- **TV & Movies** (optional, Sonarr and Radarr): Media gets **Playing · TV · Movies** tabs.
  - Posters, five across on the tablet, with what each needs: **N missing**, **Downloading**, **Searching…**, **All here** or **Not out yet**. Downloading comes first, then missing. Use **Missing only** to narrow the list.
  - Beside them: what's **Downloading** (progress, time left, waiting) and **Find all missing**.
  - Tap a show for its seasons (have / aired), the missing episodes with air dates, and what's coming up. **Find the N missing episodes** searches for exactly those, then says "Found 1 · it's in Downloading" or "Still looking". Kids can do this too.
  - The lists refresh only while Media is open and the screen is awake: the library every 5 minutes, downloads every 15 seconds.
  - Setup: run the installer once with `--arr`, paste the API keys into HA's `secrets.yaml`, then set the addresses in **Settings → Movies & TV** (admins) and tap **Test** (DEPLOY.md §3b). The keys never reach the dashboard. Without it, Media is as before.
  - Admins see **Not set up** on the tabs until an address is saved; others see no tabs.

## v0.17.0
- **Hidden calendars stay hidden on Now:** a calendar you turn off in the Calendar view is also left out of Today on Now and the count, and its chore reminders ("Garbage tomorrow") don't show in the strip. This applies to that screen only, as before. With nothing left today, Now says "Some calendars are hidden."
- **Water card** (Security): every leak sensor with Dry, Wet (red) or Offline, and the sensor's battery when it has one. The door card keeps just the lock, the door and the lock battery. A wet sensor still raises an alert in the strip.
- Art images no longer tell the museum which address the dashboard runs on (no referrer).

## v0.16.0
- **Swipe between sections:** swipe left for the next section on the rail, right for the one before (Now → Rooms → Climate…). It stops at the ends. Swipes on a light still dim it, and swipes inside a sheet, a text field or a sideways list are left alone. Touch and pen only; up and down still scroll. A short slide shows where you went (none with reduced motion). Phones too.
- **Art: swipe for another painting.** Swipe left for a new one from the same period's choices (no new museum search), right to go back to the one before. A swipe doesn't wake the screen or reset its idle time; a tap still wakes. Paintings you swiped through are kept for this session only; the next scheduled painting still comes at its time. On the Night clock a swipe does nothing.
- **Browser back/forward can't be triggered by a swipe** while the dashboard is open (the Edge kiosk flag stays the main guard; see DEPLOY.md if a swipe ever goes back).
- **Settings → Updates** (admins): the version you have, the newest signed one and when HA last checked. **Check now** asks HA to look right away; a newer one shows **Update vX ready · Hold to update** right there.
- The asleep screen now decides on finger-up: a tap wakes, a keypress wakes at once.

## v0.15.2
- Fixed: **Small clock in the corner** (and other art settings) changed from a phone didn't apply on a tablet that had saved art settings in adult mode before. Those older tablet copies held every art setting, so they're now ignored; the tablet follows the house settings again, and its future saves keep only its own changes.
- New: **Show art details** (Settings → Art mode): turn off the painting's title, artist and museum along the bottom.

## v0.15.1
- Fixed: art settings a tablet saved before v0.15 (Settings in adult mode) overrode the house's choices, so **Fill the screen** set from a phone didn't apply. A saved layer now keeps only the settings it actually set, and a tablet saves only what differs from the house.

## v0.15.0
- **Art style is a list now:** Landscapes, Seascapes, Impressionism, Still life, Flowers, Japanese woodblock prints, Portraits, Animals, Cityscapes, Winter scenes, Dutch Golden Age, Botanical illustrations; **Surprise me** (a different style each period, the same on every screen); or **Custom…** for your own words. Each preset uses the right search for each museum (prints for Japanese woodblocks on Cleveland).
  - An older free-text style moves to the matching preset ("landscape" → Landscapes), or stays as your own words.
  - Every preset finds at least 30 public-domain images on Cleveland (`npm run art-presets`). Post-Impressionism and Abstract fell short and were left out.
- **Picture:** "Show the whole picture" (default) or "Fill the screen" (may crop). A house setting, with a tablet override.

## v0.14.0
- **Changed: the 4 s grown-up hold is gone.** Adult mode is PIN only.
  - New PINs are set only while an admin allows it: on a phone, ⚙ Settings → **PINs** → **Allow PIN setup on the tablet for 10 min** (or **Close PIN setup now**). The tablet shows "PIN setup open · 9:41 left" and times the window on its own clock.
  - **Reset tablet PINs** (admins, hold) clears every PIN and the wrong-try pause on the tablet, once.
  - First run with no PINs, the pad says how to start. If nobody can unlock and no admin is at hand, there's no adult mode: see DEPLOY.md → Adult PINs.
  - The safety holds stay: door unlock, update, appliance start/stop, calendar delete, settings reset.
- **Exit** on the kid-safe tablet shows only in adult mode, as a plain tap. Other logins keep the 4 s hold.
- **Sleep** (kid-safe tablet rail): the Night clock right away (or the painting by day when art mode is on). It ends adult mode, closes sheets, and the first tap only wakes.
- The rail fits up to 10 buttons at 1097×617 with 56 px taps.
- Fixed: after the Night clock or art woke up, the next real tap was sometimes ignored too.

## v0.13.0
- **One-command release** (maintainer): `npm run release -- vX.Y.Z` pulls, checks the version and CHANGELOG, shows what's in it, tags (or accepts an existing tag on main), waits for the GitHub build, then asks for the passphrase and signs. `--dry-run` checks only. See DEPLOY.md §4.
- **Slide-to-dim, reworked for touch screens:** the tile holds the finger from the first touch, the level follows the finger from where it was (no jump), the slide starts after 8 px, and a touch the browser cancels puts the light back instead of committing. A big % shows while sliding.
- **Warmth:** tap a room on Now to open its thermostat: temperature, heating, humidity, mode and target. Auto (heat/cool) thermostats get a Heat to / Cool to range. Locked in kid-safe mode.
- **Running and paused appliances** look like lights that are on: amber, no ring.
- **Chore notices** use the event's own name ("Yard waste tomorrow") instead of "Garbage/Recycling day".

## v0.12.2
- Art mode: new source, the **Cleveland Museum of Art** (CC0 open access, no key), and **Auto** (the new default): Cleveland, then the Art Institute of Chicago, then The Met, whichever answers first. Pick it in Settings → Art mode → Source.
- Fixed: tall paintings were cropped; every painting now fits the screen.

## v0.12.1
- Art mode: the painting search is a plain request (no custom header), so no CORS pre-check that Cloudflare can block. When no painting can be loaded, the dark clock screen now says why in small text (e.g. "couldn’t reach the museum").

## v0.12.0
- **Settings (⚙)** on the rail (phone: end of Now): night hours, low-battery level, adult-mode length, art mode, calendar labels and colours, people's order and colours, names and hiding, appliance alerts.
  - Admin logins save for every screen (Home Assistant's system data); other screens update at once.
  - On the kid-safe tablet, a grown-up whose PIN is in `settingsAdults` (default: `adults`) saves for that login only; **Use house settings** undoes it. The 4 s hold and other logins get a read-only view.
  - Who is kid-safe, who is an adult, and the update sensor stay YAML-only. Older Home Assistant without system data: read-only, YAML applies.
- **Art mode** (off by default): public-domain paintings (Art Institute of Chicago, or The Met) after idle time outside night hours; new painting hourly/daily/weekly or every N hours, by style; small clock; first tap only wakes. Only the style term is sent; a failed image is skipped; offline keeps the last painting.

## v0.11.0
- Appliances on Now, above Next hours: one column each with its time left or state. Amber while running, ✓ when done, red with an alert icon when it needs a grown-up. Tap for its sheet. Busy and problem ones come first; "+N" when there are more than fit.
- The notices strip no longer repeats running/done appliances (the card shows them); appliance alerts (fridge door, low airflow…) still show there.
- Scenes and lights show as many as fit, so Now never scrolls on the wall tablet; **N more** opens the rest. Long scene names wrap to 2 lines.
- Media: a TV that is just "on" gets play/pause. **Turn on** shows only for an off TV that supports it. Unavailable TVs stay listed as Off.

## v0.10.0
- Smaller: dash.js is about 282 KB (was 342; 134 KB gzipped). The fonts carry Latin letters only (accents included), so names in other scripts use the system font character by character. The code is fully minified.
- Caching: a reload now downloads only the first 256 bytes of dash.js to check the version, and uses the browser's copy until a new release is installed. **Existing installs:** re-run the installer once, or copy the release's `loader.js` to `/config/www/family-dash/`. Admins see a reminder until then. The old loader keeps working.
- Size budget raised to 450 KB. `npm run size` (also the last step of `npm run build`) shows the size, gzip, what takes the space, and the change since the latest release.

## v0.9.4
- Whirlpool / Maytag washers and dryers: washing, rinsing, spinning, drying, cool-down and paused now read as running or paused (they showed idle), with time left from the end time.
- A problem sensor says what's wrong by name ("Low airflow") instead of "Needs attention"; machine errors and power cuts too.

## v0.9.3
- Every name on Now answers a tap: a grown-up's opens their PIN pad; a name without a Home Assistant login says so and offers the adults and the grown-up hold; on a grown-up's own login it says everything is already unlocked.
- The PIN pad shows the names Now shows (e.g. "Sam", not the HA username).
- Fixed: kid-safe also recognises the tablet by the person linked to its login, so a login whose user name differs from `kidSafeUsers` (e.g. "Wall tablet" linked to person "Kiosk") is still kid-safe.

## v0.9.2
- Adult mode shows as an amber bar across the top of every screen (name, **PINs**, **Lock**). Kid-safe no longer has a banner or label: it's the quiet default.
- On Rooms, Climate, Calendar and Security, kid-safe shows just **PIN** and the grown-up hold; on Now, tap your name.

## v0.9.1
- Tap your name on Now to unlock adult mode (kid-safe tablet). Now shows **Kid-safe** or **Adult · Name** with **Lock**.
- The PIN way in never hides: with no adult logins found, or PINs that can't load, the pad says why and offers the grown-up hold.
- Fixed: on a phone, a long notice (e.g. low batteries) spilled out of its chip over the next card. It now shows 2 lines; tap for the full list.

## v0.9.0
- Rain drops in the forecast: 1–5 drops by amount (per hour on Now and in the 24 hours; daily totals in the week). The chance of rain shows only when no amount is forecast.
- Rain amounts follow the weather's unit (mm or in); the week no longer says "mm" for inches.
- Cameras: tap one for a nearly full-screen view (full screen on a phone) with live video: WebRTC, then HLS, then the MJPEG stream, then snapshots. A **Live** / **Snapshot** badge.
- The stream stops when the sheet closes, the view changes, at night, and while the screen is hidden; it restarts when you come back.

## v0.8.0
- Edit events: grown-ups tap **Edit** on an event, on calendars that support it (Local Calendar does; Google and CalDAV often don't). A repeating event changes that one time only.
- Notes on new and edited events; they show on the event.
- All-day events can span several days (**Last day**).
- The add form starts on the calendar you used last.
- Save stays on screen while the form scrolls.

## v0.7.0
- Appliances: washers, dryers, dishwashers, fridges, freezers, ovens, cooktops and hoods, from any brand, as one tile in their room.
- Tap an appliance: status, program, progress, time left, door, temperatures; start, pause, stop where remote start is on.
- Ovens preheat only in adult mode (hold 1.2 s); cooktops are never turned on from the dashboard.
- Alerts: fridge or freezer door open, freezer too warm, an appliance error, an oven on with nobody home or for 2 h.
- Now's strip: alerts, then running appliances (least time left first), then finished ones; **+N more** opens the rest.
- Fixed: Rooms opened on "Other rooms" when the house had rooms without a floor.

## v0.6.0
- Adult PINs on the kid-safe tablet: tap **PIN**, pick a name, enter 4 digits. The 4 s hold still works too.
- First PIN needs a grown-up's 4 s hold; in adult mode, **PINs** changes or clears anyone's PIN and resets wrong tries.
- Five wrong tries pause the pad (1 min, doubling, up to 15 min), across reloads.
- "Adult mode · Name" banner with a big **Lock** button.
- Fixed: a long press no longer opens the browser's menu (room cards, cameras, chips, calendar); text fields keep it.

### Changed
- Adult (grown-up) mode now ends after `grownUpSeconds` (120 s) **without a touch**, not 120 s after unlocking. It also ends at night.
- Bundle budget raised to 350 KB.

## v0.5.0
- Calendar view: Today, 3 days, Week or Month; filter by calendar (remembered).
- Grown-ups add events (title, calendar, day, times or all day, place) and delete them with a 1.2 s hold.
- Tap "Today" on Now to open the calendar.
- The running version shows in light grey, bottom right.

## v0.4.0
- Details on tap: batteries, the forecast (24 hours and the week), calendar events, cameras (live view), rooms.
- Light tiles: slide sideways to dim; press and hold for brightness, colour temperature, colour presets and readings.
- Rooms: equal-size cards, with "+N more" opening the whole room.
- Climate: heating and cooling modes (locked for kids, like targets).
- Screens reload themselves to a newly installed release, when nobody is touching them.

## v0.3.0
- Wall tablet: **Exit** (hold 4 s) opens HA's hidden sidebar; it closes after a minute idle and brings the tablet back.
- Fits a 1080p tablet at 175% scaling (about 1097×617): Now no longer scrolls.
- Icons on scenes and floor tabs; air quality (PM2.5, VOC) on room cards; Media split into screens, speakers and groups.
- `npm test` checks the bundle stays under 300 KB.

## v0.2.0
- First public release: signed updates from the dashboard, one-command install.
