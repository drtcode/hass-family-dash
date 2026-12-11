# Family dashboard

A custom Home Assistant panel for the family: a wall tablet first, phones second.
It's built with Lit and TypeScript into one ES module, `dist/dash.js`.

| View | What it does |
|---|---|
| **Now** | Clock, greeting, weather, who's home; an attention strip (doors, leaks, batteries, garbage day); today's agenda; warmth per room; forecast; scenes; lights |
| **Rooms** | Every room, floor by floor (from HA's areas): its lights and switches, temperature and humidity, what's playing, leak sensors |
| **Climate** | Every thermostat and heater, with −/+ targets (locked on the kid-safe tablet until a grown-up holds the button) |
| **Security** | Front door lock (hold to lock or unlock), door contact, leak sensors, camera snapshots |
| **Media** | Anything playing, with artwork, transport and volume; every other screen and speaker as a tile |

Also built in:
- **Day and evening palettes**, switched by `sun.sun`, with a manual override on the rail.
- **Kid-safe profile** for the tablet user. Lights always work, but climate, unlocking, and switches and fans
  (which can run heaters or tools) need a grown-up to hold a button.
- **Night clock:** after a few idle minutes at night, the tablet dims to a clock. The first tap only wakes it.

## Commands

```bash
npm install
npm run dev        # harness at http://127.0.0.1:5173/ on a local snapshot of the house (fixtures/, not in git)
npm test           # unit tests (time zone logic)
npm run test:ui    # 32 interaction checks in Chromium (needs `npm run dev` running)
npm run shots      # screenshots to shots/ (needs `npm run dev`)
npm run build      # dist/dash.js + dist/loader.js
npm run package    # deploy/family_dash.yaml from house.config.json (+ the updater, if deploy/updater.json exists)
npm run sign -- v0.3.0   # sign a release with your passphrase (DEPLOY.md → Signed updates)
```

Harness URL options: `?user=kiosk`, `?now=<ISO>`, `?sun=up|down`, `?sample=1` (sample family
events), `?playing=1` (sample media), `?view=rooms|climate|security|media`, `?config=0` (no house settings: pure
discovery), `?rooms=0` (no registries, as on older HA).

## Where things live

- `src/panel.ts`: the panel and its five views. `src/discover.ts` finds the house's devices from HA's
  registries (`hass.entities`, `devices`, `areas`, `floors`). `src/model.ts` turns HA state into what the
  views show.
- `src/styles.ts`: the whole design system (tokens for both grades, one card, one control shape).
- `src/config.ts`: the settings and their defaults (all optional, see below). **`house.config.json`** holds this
  house's settings. They reach the panel through `panel_custom`'s `config:`, so `dash.js` carries no house data
  (files under `/local/` are public).
- `DEPLOY.md`: installing on Home Assistant, signed updates, the wall tablet.
- `house.example.json`: example settings. Copy it to `house.config.json`, which git ignores, so your house's
  details never reach the repo.

## Settings

With no settings at all, the panel discovers everything and works in any Home Assistant (2024.4 or newer for
Rooms). Settings only override what discovery can't know:

| Key | Unset (discovered) | Set |
|---|---|---|
| `people` | every `person.*` except kid-safe users | the family in order; kids can be listed by name with no entity |
| `kidSafeUsers` | none | HA user names that get the kid-safe profile and night clock |
| `calendars` | every `calendar.*`; garbage/recycling calendars become reminders | which calendars, with label, colour, `chore` |
| `lights` | lights that are in a room and online | the Lights card on Now (ids, in order) |
| `scenes`, `climate`, `cameras`, `media`, `leaks` | all, ordered by floor and room | which ones, in order |
| `frontDoor` | the first lock, plus its device's door and jam sensors | `{ lock, contact, jammed, battery }` |
| `weather` | the first `weather.*` | an entity id |
| `names` | HA's names in sentence case; room names dropped inside rooms ("Lamp") | `{ "entity_or_area_id": "Name" }` |
| `hide` | entities HA hides, plus config and diagnostic entities | ids, area ids or patterns like `media_player.*_group` |
| `night`, `grownUpSeconds`, `lowBattery` | 21–6 h after 3 idle min; 120 s; 40 % | numbers |

List entries can be plain ids or `{ "entity": "…", "name": "…" }`.

## Design rules (from the plan)

- Mostly neutral colours. Lamp amber is the one accent and means "on"; red means "needs a grown-up".
- **Switzer** sets every number (its digits share one width, so nothing jitters). **General Sans**
  sets words only (greetings, headings).
- Taps: 56px on the tablet, 44px on phones. Text contrast: 7:1 for reading, 4.5:1 for labels.
- Motion: cards lift 2px, buttons press, and one entrance on load. Nothing moves on scroll, and
  everything rests under reduced motion.
