# Changelog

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
