// Screenshots of the dev harness. Run `npm run dev` first. They run on the made-up house (fixtures.sample/) by default.
// `--house` shows your own snapshot (fixtures/) instead: save those PNGs only in hass-dash-ops (rounds/vX.Y.Z/shots/), never in a public repo,
// because they show the house. Every PNG goes to shots/ (git-ignored). Each page asks the dev server for its set with the
// `x-dash-fixtures` header (scripts/fixture-set.mjs), so it works whatever the server serves by default.
// Every row picks lights and rooms by position, so any snapshot works. The shots run on N workers (default 4), each on its own page.
// `--only text` keeps the shots with that text in their name, in any case.
// node scripts/shots.mjs [scale] [--house] [--workers N] [--only text] -> shots/*.png
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { parseShotArgs, pickShots } from './shots-args.mjs';
import { runPool } from './ui-pool.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
let opts;
try { opts = parseShotArgs(process.argv.slice(2)); }
catch (e) { console.error(`shots: ${e.message}`); process.exit(2); }
const { scale, house, workers, only } = opts;
const set = house ? 'house' : 'sample';
const base = 'http://127.0.0.1:5173/';
const morning = '2026-12-11T07:42:00Z'; // the harness runs on GMT
const evening = '2026-12-11T19:55:00Z';

const shots = [
  ['tablet-morning-sample', 1280, 800, `?now=${morning}&sun=up&sample=1`],
  ['tablet-evening-live', 1280, 800, `?now=${evening}&sun=down`],
  ['tablet-climate-kiosk', 1280, 800, `?now=${evening}&sun=down&view=climate&user=kiosk`],
  ['tablet-rooms', 1280, 800, `?now=${evening}&sun=down&view=rooms`],
  ['tablet-rooms-kiosk', 1280, 800, `?now=${morning}&sun=up&view=rooms&user=kiosk`],
  ['phone-rooms', 390, 844, `?now=${morning}&sun=up&view=rooms`],
  ['tablet-security', 1280, 800, `?now=${morning}&sun=up&view=security`],
  ['tablet-media', 1280, 800, `?now=${evening}&sun=down&view=media&playing=1`],
  ['phone-media', 390, 844, `?now=${morning}&sun=up&view=media&playing=1`],
  ['tablet-night-kiosk', 1280, 800, `?now=2026-12-11T23:30:00Z&sun=down&user=kiosk`],
  ['tablet-real-now-sample', 1097, 617, `?now=${morning}&sun=up&sample=1&sidebar=hidden&user=kiosk`],
  ['tablet-real-now-evening', 1097, 617, `?now=${evening}&sun=down&sidebar=hidden&user=kiosk`],
  ['tablet-real-rooms', 1097, 617, `?now=${evening}&sun=down&view=rooms&air=1&sidebar=hidden`],
  ['tablet-real-climate-kiosk', 1097, 617, `?now=${evening}&sun=down&view=climate&user=kiosk&sidebar=hidden`],
  ['tablet-real-security', 1097, 617, `?now=${morning}&sun=up&view=security&sidebar=hidden`],
  ['tablet-real-media', 1097, 617, `?now=${evening}&sun=down&view=media&playing=1&sidebar=hidden`],
  ['tablet-real-night-kiosk', 1097, 617, `?now=2026-12-11T23:30:00Z&sun=down&user=kiosk&sidebar=hidden`],
  ['tablet-real-rooms-upstairs', 1097, 617, `?now=${evening}&sun=down&view=rooms&busy=1&sidebar=hidden`],
  ['tablet-real-sheet-room', 1097, 617, `?now=${evening}&sun=down&view=rooms&busy=1&sidebar=hidden`, 'room'],
  ['tablet-real-sheet-device', 1097, 617, `?now=${morning}&sun=up&sidebar=hidden`, 'device'],
  ['tablet-real-sheet-forecast', 1097, 617, `?now=${morning}&sun=up&sidebar=hidden`, 'forecast'],
  ['phone-sheet-batteries', 390, 844, `?now=${morning}&sun=up`, 'batteries'],
  ['phone-sheet-forecast', 390, 844, `?now=${morning}&sun=up`, 'forecast'],
  ['phone-sheet-event', 390, 844, `?now=${morning}&sun=up&sample=1`, 'event'],
  ['phone-sheet-device', 390, 844, `?now=${morning}&sun=up`, 'device'],
  ['phone-sheet-room', 390, 844, `?now=${morning}&sun=up&view=rooms&busy=1`, 'room'],
  ['phone-sheet-camera', 390, 844, `?now=${morning}&sun=up&view=security`, 'camera'],
  ['tablet-real-sheet-camera-live', 1097, 617, `?now=${morning}&sun=up&view=security&sidebar=hidden&cams=webrtc`, 'camera'],
  ['phone-sheet-camera-live', 390, 844, `?now=${morning}&sun=up&view=security&cams=webrtc`, 'camera'],
  ['tablet-real-now-rain', 1097, 617, `?now=${morning}&sun=up&sidebar=hidden&user=kiosk&rain=1`],
  ['tablet-real-sheet-forecast-rain', 1097, 617, `?now=${morning}&sun=up&sidebar=hidden&rain=1`, 'forecast'],
  ['phone-sheet-forecast-rain', 390, 844, `?now=${morning}&sun=up&rain=1`, 'forecast'],
  ['phone-now-kiosk-long-batteries', 390, 844, `?now=${morning}&sun=up&user=kiosk&batteries=long`],
  ['phone-climate', 390, 844, `?now=${evening}&sun=down&view=climate`],
  ['tablet-real-calendar-week', 1097, 617, `?now=${morning}&sun=up&sample=1&view=calendar&sidebar=hidden`],
  ['tablet-real-calendar-month', 1097, 617, `?now=${morning}&sun=up&sample=1&view=calendar&sidebar=hidden`, 'month'],
  ['tablet-real-sheet-add', 1097, 617, `?now=${morning}&sun=up&sample=1&view=calendar&sidebar=hidden`, 'add'],
  ['phone-calendar', 390, 844, `?now=${morning}&sun=up&sample=1&view=calendar`],
  ['phone-calendar-month', 390, 844, `?now=${morning}&sun=up&sample=1&view=calendar`, 'month'],
  ['phone-sheet-add', 390, 844, `?now=${morning}&sun=up&sample=1&view=calendar`, 'add'],
  ['tablet-real-sheet-edit', 1097, 617, `?now=${morning}&sun=up&sample=1&view=calendar&sidebar=hidden&calfeat=7`, 'edit'],
  ['phone-sheet-edit', 390, 844, `?now=${morning}&sun=up&sample=1&view=calendar&calfeat=7`, 'edit'],
  ['phone-morning-sample', 390, 844, `?now=${morning}&sun=up&sample=1`],
  ['phone-evening-live', 390, 844, `?now=${evening}&sun=down`],
  ['tablet-pin-pad', 1280, 800, `?now=${evening}&sun=down&view=climate&user=kiosk&pins=1`, 'pin'],
  ['tablet-real-pin-pad', 1097, 617, `?now=${evening}&sun=down&view=climate&user=kiosk&pins=1&sidebar=hidden`, 'pin'],
  ['tablet-real-pin-first', 1097, 617, `?now=${morning}&sun=up&view=climate&user=kiosk&sidebar=hidden`, 'pin'],
  ['tablet-real-adult-mode', 1097, 617, `?now=${morning}&sun=up&view=climate&user=kiosk&sidebar=hidden`, 'grownup'],
  ['tablet-real-pins-manage', 1097, 617, `?now=${morning}&sun=up&view=climate&user=kiosk&pins=1&sidebar=hidden`, 'pins'],
  ['phone-pin-pad', 390, 844, `?now=${morning}&sun=up&view=climate&user=kiosk&pins=1`, 'pin'],
  ['tablet-appliances-rooms', 1280, 800, `?now=${evening}&sun=down&view=rooms&appliances=1`],
  ['tablet-real-appliances-now', 1097, 617, `?now=${evening}&sun=down&appliances=1&sidebar=hidden&user=kiosk`],
  ['tablet-real-appliances-rooms', 1097, 617, `?now=${evening}&sun=down&view=rooms&appliances=1&sidebar=hidden`],
  ['tablet-real-sheet-dishwasher', 1097, 617, `?now=${evening}&sun=down&view=rooms&appliances=1&sidebar=hidden`, 'dishwasher'],
  ['tablet-real-sheet-notices', 1097, 617, `?now=${evening}&sun=down&appliances=1&update=v9.9.9`, 'notices'],
  ['phone-appliances-now', 390, 844, `?now=${morning}&sun=up&appliances=1`],
  ['phone-sheet-dishwasher', 390, 844, `?now=${morning}&sun=up&view=rooms&appliances=1`, 'dishwasher'],
  ['tablet-real-tv-on', 1097, 617, `?now=${evening}&sun=down&tv=on&view=media`],
  ['tablet-real-adult-appliances', 1097, 617, `?now=${morning}&sun=up&appliances=1&user=kiosk&view=climate`, 'grownupNow'],
  ['tablet-settings', 1280, 800, `?now=${morning}&sun=up`, 'settings'],
  ['tablet-real-settings-tablet', 1097, 617, `?now=${morning}&sun=up&user=kiosk&pins=1&view=climate`, 'settingsKiosk'],
  ['phone-settings', 390, 844, `?now=${morning}&sun=up`, 'settings'],
  ['tablet-real-art', 1097, 617, `?now=${morning.replace('07:42', '14:00')}&sun=up&user=kiosk&art=1`],
  ['tablet-real-art-offline', 1097, 617, `?now=${morning.replace('07:42', '14:00')}&sun=up&user=kiosk&art=fail`],
  ['tablet-real-intl-names', 1097, 617, `?now=${morning}&sun=up&intl=1`],
  ['phone-intl-names', 390, 844, `?now=${morning}&sun=up&intl=1`],
  ['tablet-real-pin-setup-open', 1097, 617, `?now=${morning}&sun=up&view=climate&user=kiosk&sidebar=hidden`, 'pinSetup'],
  ['phone-settings-pins', 390, 844, `?now=${morning}&sun=up`, 'settingsPins'],
  ['tablet-real-sleep', 1097, 617, `?now=${morning}&sun=up&user=kiosk&sidebar=hidden`, 'sleep'],
  ['phone-settings-art', 390, 844, `?now=${morning}&sun=up`, 'settingsArt'],
  ['tablet-real-art-cover', 1097, 617, `?now=${morning.replace('07:42', '14:00')}&sun=up&user=kiosk&art=1`, 'artCover'],
  ['tablet-real-sheet-thermostat', 1097, 617, `?now=${morning}&sun=up&sidebar=hidden`, 'thermostat'],
  ['phone-sheet-thermostat', 390, 844, `?now=${morning}&sun=up&user=kiosk`, 'thermostat'],
  ['tablet-real-dimming', 1097, 617, `?now=${evening}&sun=down&sidebar=hidden`, 'dimming'],
  ['tablet-real-security-water', 1097, 617, `?now=${morning}&sun=up&view=security`],
  ['phone-security-water', 390, 844, `?now=${morning}&sun=up&view=security`],
  ['tablet-real-media-tv', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'tv'],
  ['tablet-real-media-show', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'tvShow'],
  ['tablet-real-media-add', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'tvAdd'],
  ['tablet-settings-folders', 1097, 617, `?now=${morning}&sun=up&arr=1`, 'setFolders'],
  ['phone-settings-folders', 390, 844, `?now=${morning}&sun=up&arr=1`, 'setFolders'],
  ['phone-media-add', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'tvAdd'],
  ['phone-media-tv', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'tv'],
  // v0.21: Add's popover on a result; search and A–Z in a big library
  ['tablet-real-media-add-pop', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'tvAddPop'],
  ['phone-media-add-pop', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'tvAddPop'],
  ['tablet-media-add-pop-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'tvAddPopKid'],
  ['tablet-media-tv-az', 1097, 617, `?now=${morning}&sun=up&arr=big&view=media`, 'tvAz'],
  ['phone-media-tv-az', 390, 844, `?now=${morning}&sun=up&arr=big&view=media`, 'tvAz'],
  // v0.22: the show sheet (Watching per season), kid-safe (🔒), a movie, the phone
  ['tablet-media-show-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'tvShowQ'],
  ['tablet-media-movie', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'mvShow'],
  // v0.23: a movie's Preview (the stub stands in for YouTube), its kid-safe lock, and the Movie previews switch
  ['tablet-media-movie-preview', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'mvPreview'],
  ['tablet-media-movie-preview-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&view=media`, 'mvPreview'],
  ['phone-media-movie-preview', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'mvPreview'],
  ['phone-media-movie-preview-evening', 390, 844, `?now=${evening}&sun=down&arr=1&view=media`, 'mvPreview'],
  ['tablet-media-movie-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'mvShowLocked'],
  ['tablet-settings-previews', 1097, 617, `?now=${morning}&sun=up&arr=1`, 'setPreviews'],
  ['phone-settings-previews', 390, 844, `?now=${morning}&sun=up&arr=1`, 'setPreviews'],
  // v0.24: Delete on a show's or movie's page, its confirm row, and the kid-safe lock
  ['tablet-media-show-delete', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'delShow'],
  ['tablet-media-show-delete-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&view=media`, 'delShow'],
  ['phone-media-show-delete', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'delShow'],
  ['phone-media-show-delete-evening', 390, 844, `?now=${evening}&sun=down&arr=1&view=media`, 'delShow'],
  ['tablet-media-show-delete-confirm', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'delShowConfirm'],
  ['phone-media-show-delete-confirm', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'delShowConfirm'],
  ['tablet-media-show-delete-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'delShow'],
  ['tablet-media-movie-delete', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'delMovie'],
  ['phone-media-show', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'tvShowQ'],
  ['phone-settings-updates', 390, 844, `?now=${morning}&sun=up&update=v0.0.1&checkto=v9.9.9`, 'updates'],
  ['phone-settings-arr', 390, 844, `?now=${morning}&sun=up&arr=1&arrstatus=selfsigned`, 'settingsArr'],
  ['tablet-settings-arr', 1097, 617, `?now=${morning}&sun=up&arr=1&arrstatus=selfsigned`, 'settingsArr'],
  ['tablet-settings-quality', 1097, 617, `?now=${morning}&sun=up&arr=1`, 'setQuality'],
  ['phone-settings-quality', 390, 844, `?now=${morning}&sun=up&arr=1`, 'setQuality'],
  ['tablet-settings-tags', 1097, 617, `?now=${morning}&sun=up&arr=1`, 'setTags'],  // v0.29: the library bar's Watching switch, and Preview on Add's movie results
  ['tablet-media-tv-watching-on', 1097, 617, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'tvWatchOn'],
  ['tablet-media-tv-watching-off', 1097, 617, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'tvWatchOff'],
  ['tablet-media-mv-watching-on', 1097, 617, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'mvWatchOn'],
  ['tablet-media-mv-watching-off', 1097, 617, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'mvWatchOff'],
  ['tablet-media-tv-watching-on-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&arrunwatched=1&view=media`, 'tvWatchOn'],
  ['tablet-media-mv-add-preview', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'mvAddPreview'],
  ['tablet-media-mv-add-preview-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&view=media`, 'mvAddPreview'],
  ['tablet-media-mv-add-preview-open', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'mvAddPreviewOpen'],
  ['tablet-media-mv-add-preview-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'mvAddPreview'],
  ['tablet-media-mv-add-preview-down', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'mvAddPreviewDown'],
  ['phone-media-tv-watching-on', 390, 844, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'tvWatchOn'],
  ['phone-media-tv-watching-off', 390, 844, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'tvWatchOff'],
  ['phone-media-mv-watching-on', 390, 844, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'mvWatchOn'],
  ['phone-media-mv-watching-off', 390, 844, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'mvWatchOff'],
  ['phone-media-tv-watching-on-evening', 390, 844, `?now=${evening}&sun=down&arr=1&arrunwatched=1&view=media`, 'tvWatchOn'],
  ['phone-media-mv-add-preview', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'mvAddPreview'],
  ['phone-media-mv-add-preview-evening', 390, 844, `?now=${evening}&sun=down&arr=1&view=media`, 'mvAddPreview'],
  ['phone-media-mv-add-preview-open', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'mvAddPreviewOpen'],
  ['phone-media-mv-add-preview-kiosk', 390, 844, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'mvAddPreview'],
  ['phone-media-mv-add-preview-down', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'mvAddPreviewDown'],
  // v0.32: the Marked for delete list and its button, Missing only with Watching off, Find's "N more", Replace on a show's sheet
  ['tablet-media-marked-side', 1097, 617, `?now=${morning}&sun=up&arr=1&arrdel=1&view=media`, 'markedSide'],
  ['tablet-media-marked-side-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&arrdel=1&view=media`, 'markedSide'],
  ['phone-media-marked-side', 390, 844, `?now=${morning}&sun=up&arr=1&arrdel=1&view=media`, 'markedSide'],
  ['phone-media-marked-side-evening', 390, 844, `?now=${evening}&sun=down&arr=1&arrdel=1&view=media`, 'markedSide'],
  ['tablet-media-marked-sheet', 1097, 617, `?now=${morning}&sun=up&arr=1&arrdel=1&view=media`, 'markedSheet'],
  ['tablet-media-marked-sheet-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&arrdel=1&view=media`, 'markedSheet'],
  ['phone-media-marked-sheet', 390, 844, `?now=${morning}&sun=up&arr=1&arrdel=1&view=media`, 'markedSheet'],
  ['phone-media-marked-sheet-evening', 390, 844, `?now=${evening}&sun=down&arr=1&arrdel=1&view=media`, 'markedSheet'],
  ['tablet-media-missing-unwatched', 1097, 617, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'missUnwatched'],
  ['tablet-media-missing-unwatched-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&arrunwatched=1&view=media`, 'missUnwatched'],
  ['phone-media-missing-unwatched', 390, 844, `?now=${morning}&sun=up&arr=1&arrunwatched=1&view=media`, 'missUnwatched'],
  ['phone-media-missing-unwatched-evening', 390, 844, `?now=${evening}&sun=down&arr=1&arrunwatched=1&view=media`, 'missUnwatched'],
  ['tablet-media-find-more', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'findMore'],
  ['tablet-media-find-more-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&view=media`, 'findMore'],
  ['phone-media-find-more', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'findMore'],
  ['phone-media-find-more-evening', 390, 844, `?now=${evening}&sun=down&arr=1&view=media`, 'findMore'],
  ['tablet-media-show-downloading', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'showDl'],
  ['tablet-media-show-downloading-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&view=media`, 'showDl'],
  ['phone-media-show-downloading', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'showDl'],
  ['phone-media-show-downloading-evening', 390, 844, `?now=${evening}&sun=down&arr=1&view=media`, 'showDl'],
  ['tablet-media-show-replace-confirm', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media`, 'showDlConfirm'],
  ['tablet-media-show-replace-confirm-evening', 1097, 617, `?now=${evening}&sun=down&arr=1&view=media`, 'showDlConfirm'],
  ['phone-media-show-replace-confirm', 390, 844, `?now=${morning}&sun=up&arr=1&view=media`, 'showDlConfirm'],
  ['phone-media-show-replace-confirm-evening', 390, 844, `?now=${evening}&sun=down&arr=1&view=media`, 'showDlConfirm'],
  ['tablet-media-marked-side-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&arrdel=1&view=media&user=kiosk&pins=1`, 'markedSide'],
  ['tablet-media-show-downloading-kiosk', 1097, 617, `?now=${morning}&sun=up&arr=1&view=media&user=kiosk&pins=1`, 'showDl'],
  // v0.33: kid PINs, each kid's limit, Settings → PINs and the installer line, the taller "+N more"; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const kid = `${q}&user=kiosk&kids=1&kid=1`;
    return [
      [`${vp}-v33-kid-now${grade}`, w, h, `${kid}&sample=1`],
      [`${vp}-v33-kid-pad${grade}`, w, h, `${q}&user=kiosk&kids=1&pins=1&view=climate`, 'kidPad'],
      [`${vp}-v33-kid-add${grade}`, w, h, `${kid}&arr=1&view=media`, 'mvAddPreview'],
      [`${vp}-v33-kid-rooms${grade}`, w, h, `${kid}&chores=1&view=rooms`],
      [`${vp}-v33-settings-pins${grade}`, w, h, `${q}&kids=1`, 'settingsPins'],
      [`${vp}-v33-settings-folders${grade}`, w, h, `${q}&kids=1&arr=1`, 'setFolders'],
      [`${vp}-v33-settings-installer${grade}`, w, h, `${q}&update=v0.0.1&arr=1&arrold=031&chores=1`, 'installer'],
      [`${vp}-v33-rooms-more${grade}`, w, h, `${q}&view=rooms&busy=1`],
    ];
  })),
  // v0.34: Hold to update, the restart that waits (Now and Settings) and runs, the one installer line, and Missing only with Watching off
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const wait = `${q}&update=v0.0.1&hafiles=restart`;
    return [
      [`${vp}-v34-update-ready${grade}`, w, h, `${q}&update=v9.9.9`, 'settings'],
      [`${vp}-v34-restart-now${grade}`, w, h, wait, 'restartNow'],
      [`${vp}-v34-restart-settings${grade}`, w, h, wait, 'settings'],
      [`${vp}-v34-restarting${grade}`, w, h, `${wait}&restartha=never`, 'restarting'],
      [`${vp}-v34-installer${grade}`, w, h, `${q}&update=v0.0.1&hafiles=old&arr=1&chores=1`, 'installer'],
      [`${vp}-v34-miss-unwatched${grade}`, w, h, `${q}&arr=1&arrunwatched=1&arrunaired=1&view=media`, 'missUnwatched'],
    ];
  })),
  // v0.35: Security wide again and with the door hidden, a phone header with four people, adding a person, Hidden now with a
  // person and the door, the kid's Change PIN and its pad, and Add starting on the signed-in kid; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const kid = `${q}&user=kiosk&kids=1&kid=1`;
    return [
      [`${vp}-v35-security${grade}`, w, h, `${q}&view=security`],
      [`${vp}-v35-security-hidden${grade}`, w, h, `${q}&view=security&hidefam=1`],
      [`${vp}-v35-now-people${grade}`, w, h, `${q}&people=4`],
      [`${vp}-v35-add-person${grade}`, w, h, `${q}&addperson=1`, 'addPerson'],
      [`${vp}-v35-hidden-now${grade}`, w, h, `${q}&hidefam=1`, 'hiddenNow'],
      [`${vp}-v35-kid-bar${grade}`, w, h, kid],
      [`${vp}-v35-own-pin${grade}`, w, h, kid, 'ownPin'],
      [`${vp}-v35-kid-add${grade}`, w, h, `${kid}&arr=1&view=media`, 'kidAddPop'],
    ];
  })),
  // v0.36: a name on a room card, who a chore is for and "Who did it?", streak lines, a photo on its row and in its sheet, the form's Who and photo,
  // Manage chores with Who and an import preview, and a signed-in kid's All chores; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden&view=rooms&chores=people&kids=1`;
    const me = `${q}&me=1`;
    return [
      [`${vp}-v36-card${grade}`, w, h, me, 'cardName'],
      [`${vp}-v36-all${grade}`, w, h, me, 'allChores'],
      [`${vp}-v36-who${grade}`, w, h, me, 'whoDid'],
      [`${vp}-v36-photo-row${grade}`, w, h, me, 'photoRow'],
      [`${vp}-v36-photo${grade}`, w, h, me, 'photoSheet'],
      [`${vp}-v36-edit${grade}`, w, h, me, 'choreEdit'],
      [`${vp}-v36-manage${grade}`, w, h, me, 'manageImport'],
      [`${vp}-v36-report${grade}`, w, h, me, 'reportStreaks'],
      [`${vp}-v36-kid${grade}`, w, h, `${q}&user=kiosk&kid=1`, 'allChores'],
    ];
  })),
  // v0.37: the side column (each download's state, Marked for delete under Find all missing), the kids' rules in Folders, Hidden
  // tags closed and open, and People with its PIN states, the choice line and a grown-up not on the list; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const side = `${q}&arr=1&arrqueue=states&arrdel=1&view=media`;
    return [
      [`${vp}-v37-side${grade}`, w, h, side, 'sideTop'],
      [`${vp}-v37-side-end${grade}`, w, h, side, 'sideEnd'],
      [`${vp}-v37-folders${grade}`, w, h, `${q}&arr=1&kids=setup`, 'folders'],
      [`${vp}-v37-folders-kids${grade}`, w, h, `${q}&arr=1&kids=1`, 'folders'],
      [`${vp}-v37-tags${grade}`, w, h, `${q}&arr=1`, 'setTags'],
      [`${vp}-v37-tags-open${grade}`, w, h, `${q}&arr=1`, 'tagsOpen'],
      [`${vp}-v37-people${grade}`, w, h, `${q}&kids=1`, 'settingsPins'],
      [`${vp}-v37-people-choice${grade}`, w, h, `${q}&kids=1`, 'pinChoice'],
      [`${vp}-v37-people-end${grade}`, w, h, `${q}&kids=1`, 'pinsEnd'],
      [`${vp}-v37-people-away${grade}`, w, h, `${q}&addperson=away`, 'settingsPins'],
    ];
  })),
  // v0.38: paused and stuck downloads on posters and sheets, unwatched shows, the holds on Now and in Settings, the amber bar,
  // long names in the header and All chores' phone taps; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const dl = `${q}&arr=1&arrqueue=library&view=media`;
    const wait = `${q}&update=v0.0.1&hafiles=restart`;
    return [
      [`${vp}-v38-library${grade}`, w, h, dl, 'tvWatchOn'],
      [`${vp}-v38-show${grade}`, w, h, dl, 'tvShow'],
      [`${vp}-v38-movie${grade}`, w, h, dl, 'mvFox'],
      [`${vp}-v38-unwatched${grade}`, w, h, `${q}&arr=1&arrunwatched=1&view=media`, 'tvWatchOff'],
      [`${vp}-v38-restart-now${grade}`, w, h, wait, 'restartNow'],
      [`${vp}-v38-restart-settings${grade}`, w, h, wait, 'settings'],
      [`${vp}-v38-update-now${grade}`, w, h, `${q}&update=v9.9.9`],
      [`${vp}-v38-update-settings${grade}`, w, h, `${q}&update=v9.9.9`, 'settings'],
      [`${vp}-v38-adult-bar${grade}`, w, h, `${q}&user=kiosk`, 'grownupNow'],
      [`${vp}-v38-long-names${grade}`, w, h, `${q}&people=4&names=long`],
      [`${vp}-v38-all-chores${grade}`, w, h, `${q}&view=rooms&chores=1`, 'allChores'],
    ];
  })),
  // v0.39: the stale library offline, Replace on a download that can't be added, the holds off while disconnected, the bigger tap
  // targets, long names in the header, Now and Folders with wider text; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const dl = `${q}&arr=1&arrqueue=library&view=media`;
    return [
      [`${vp}-v39-library-offline${grade}`, w, h, dl, 'tvOffline'],
      [`${vp}-v39-replace-blocked${grade}`, w, h, dl, 'sideTop'],
      [`${vp}-v39-security-disconnected${grade}`, w, h, `${q}&view=security`, 'disconnect'],
      [`${vp}-v39-adult-appliances${grade}`, w, h, `${q}&appliances=1&user=kiosk`, 'grownupNow'],
      [`${vp}-v39-long-names${grade}`, w, h, `${q}&people=4&names=long`],
      [`${vp}-v39-calendar${grade}`, w, h, `${q}&sample=1&view=calendar`],
      [`${vp}-v39-climate-kiosk${grade}`, w, h, `${q}&view=climate&user=kiosk`],
      [`${vp}-v39-rooms-chores${grade}`, w, h, `${q}&view=rooms&chores=1`],
      [`${vp}-v39-folders${grade}`, w, h, `${q}&arr=1&people=1&names=long`, 'folders'],
      [`${vp}-v39-add-pop${grade}`, w, h, `${q}&arr=1&view=media`, 'tvAddPop'],
    ];
  })),
  // v0.40: Manage chores as a narrow table (and a changed row with a long name), All chores filtered to one person, and an import with photos;
  // tablet and phone, day and evening. One more on the tablet with no room icons from Home Assistant.
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden&view=rooms&chores=people&kids=1&areaicons=1`;
    return [
      [`${vp}-v40-manage${grade}`, w, h, q, 'manageTable'],
      [`${vp}-v40-manage-row${grade}`, w, h, q, 'manageRow'],
      [`${vp}-v40-by-person${grade}`, w, h, q, 'byPerson'],
      [`${vp}-v40-mine${grade}`, w, h, `${q}&user=kiosk&kid=1`, 'mine'],
      [`${vp}-v40-import${grade}`, w, h, q, 'importPhotos'],
    ];
  })),
  ['tablet-v40-manage-no-icons', 1097, 617, `?now=${morning}&sun=up&sidebar=hidden&view=rooms&chores=people&kids=1`, 'manageTable'],
  // v0.41: Settings → People's More line, the Link line and a removed person above Save (desktop and phone), and a tablet with its own
  // People and hide lists (the notes); day and evening
  ...[['tablet', 1280, 800], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden&kids=1&haskai=1&chores=people`;
    return [
      [`${vp}-v41-more${grade}`, w, h, q, 'moreLine'],
      [`${vp}-v41-link${grade}`, w, h, q, 'linkLine'],
      [`${vp}-v41-removed${grade}`, w, h, q, 'removed'],
    ];
  })),
  ...[['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden&user=kiosk&ownlists=1&adult=1`;
    return [
      [`tablet-v41-own-people${grade}`, 1097, 617, q, 'ownPeople'],
      [`tablet-v41-own-hide${grade}`, 1097, 617, q, 'ownHide'],
    ];
  }),
  // v0.42: Settings in a house with neither TV & Movies nor House chores: before each install, the steps after it, and House chores
  // once Home Assistant has restarted; desktop and phone, day and evening
  ...[['tablet', 1280, 800], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden&addparts=1`;
    return [
      [`${vp}-v42-arr-add${grade}`, w, h, q, 'partArr'],
      [`${vp}-v42-arr-steps${grade}`, w, h, q, 'partArrSteps'],
      [`${vp}-v42-arr-steps-end${grade}`, w, h, q, 'partArrStepsEnd'],
      [`${vp}-v42-chores-add${grade}`, w, h, q, 'partChores'],
      [`${vp}-v42-chores-entry${grade}`, w, h, q, 'partChoresEntry'],
    ];
  })),
  // v0.44: controls off while cut, with the line (?cut=, or cut by the shot once its sheet is open), and the fits: long notices, Today,
  // Climate on a phone, Manage chores; tablet and phone, day and evening
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    const cut = `${q}&cut=disconnected`;
    const kid = `${cut}&user=kiosk`;
    return [
      [`${vp}-v44-now-kid-cut${grade}`, w, h, kid],
      [`${vp}-v44-now-adult-cut${grade}`, w, h, `${kid}&adult=1&appliances=1`],
      [`${vp}-v44-rooms-cut${grade}`, w, h, `${cut}&view=rooms`],
      [`${vp}-v44-climate-cut${grade}`, w, h, `${q}&cut=offline&view=climate`],
      [`${vp}-v44-light-cut${grade}`, w, h, `${q}&view=rooms`, 'lightCut'],
      [`${vp}-v44-tv-cut${grade}`, w, h, `${q}&arr=1&view=media`, 'tvCut'],
      [`${vp}-v44-title-cut${grade}`, w, h, `${q}&arr=1&arrqueue=library&view=media`, 'titleCut'],
      [`${vp}-v44-all-chores-cut${grade}`, w, h, `${q}&view=rooms&chores=1`, 'choresCut'],
      [`${vp}-v44-people-cut${grade}`, w, h, `${q}&kids=1`, 'peopleCut'],
      [`${vp}-v44-camera-cut${grade}`, w, h, `${q}&view=security`, 'cameraCut'],
      [`${vp}-v44-now-adult${grade}`, w, h, `${q}&user=kiosk&adult=1&appliances=1&climates=6`],
      [`${vp}-v44-long-notice${grade}`, w, h, q, 'longNotice'],
      [`${vp}-v44-climate${grade}`, w, h, `${q}&view=climate&climates=2`, 'thermoRange'],
      [`${vp}-v44-manage-scrolled${grade}`, w, h, `${q}&view=rooms&chores=people&kids=1&areaicons=1`, 'manageScrolled'],
      [`${vp}-v44-own-names${grade}`, w, h, `${q}&user=kiosk&ownlists=1&adult=1`, 'ownHide'],
      [`${vp}-v44-reset${grade}`, w, h, q, 'resetRow'],
    ];
  })),
  ['phone360-v44-climate', 360, 800, `?now=${morning}&sun=up&view=climate&climates=2`, 'thermoRange'],
  // v0.43: TV & Movies after an add whose check failed
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    return [
      [`${vp}-v43-arr-nocheck${grade}`, w, h, `${q}&addparts=1&partsyaml=1`, 'partArrNoCheck'],
    ];
  })),
  // v0.45: the self-signed tick (and before the restart, with the old switch on), Test on a certificate that isn't trusted, and Now
  ...[['tablet', 1097, 617], ['phone', 390, 844]].flatMap(([vp, w, h]) => [['', morning, 'up'], ['-evening', evening, 'down']].flatMap(([grade, at, sun]) => {
    const q = `?now=${at}&sun=${sun}&sidebar=hidden`;
    return [
      [`${vp}-v45-arr${grade}`, w, h, `${q}&arr=1`, 'arrTicked'],
      [`${vp}-v45-arr-old${grade}`, w, h, `${q}&arr=1&arrold=044`, 'arrOldSwitch'],
      [`${vp}-v45-arr-cert${grade}`, w, h, `${q}&arr=1&arrstatus=selfsigned`, 'settingsArr'],
      [`${vp}-v45-now-kid${grade}`, w, h, `${q}&user=kiosk`],
      [`${vp}-v45-now-adult${grade}`, w, h, `${q}&user=kiosk&adult=1&appliances=1`],
    ];
  })),
];

/** ?addparts: writes what an add (and a restart) left in the pretend house, opens Settings and scrolls to that part's section. */
const partSheet = (part, added = [], started = []) => async (p, page) => {
  await page.evaluate(([a, s]) => {
    const marker = window.dash.states['sensor.family_dash_files'].state;
    const which = (list) => ({ arr: list.includes('arr'), chores: list.includes('chores') });
    localStorage.setItem('mock-ha-files', JSON.stringify({ loaded: marker, disk: marker, parts: { added: which(a), started: which(s), line: false, keys: false } }));
  }, [added, started]);
  await sheets.settings(p); await page.waitForTimeout(900);
  await p.locator(`dash-modal .partsec[data-part=${part}]`).evaluate((el) => el.previousElementSibling.scrollIntoView());
};

/** Home Assistant drops (?cut= does it by itself half a second after the page opens: a sheet is opened first here). */
const drop = async (page) => { await page.evaluate(() => window.dash.socket(false)); await page.waitForTimeout(300); };

// Open a detail sheet before the shot.
const sheets = {
  lightCut: async (p, page) => { await p.locator('button.tile.light[aria-pressed="true"]').first().click({ delay: 900 }); await page.waitForTimeout(500); await drop(page); },
  tvCut: async (p, page) => { await sheets.tv(p, page); await drop(page); },
  titleCut: async (p, page) => { await sheets.tv(p, page); await p.locator('button.poster', { hasText: 'Harbor Lights' }).click(); await page.waitForTimeout(1000); await drop(page); },
  choresCut: async (p, page) => { await sheets.allChores(p, page); await drop(page); },
  peopleCut: async (p, page) => { await sheets.settingsPins(p, page); await drop(page); },
  cameraCut: async (p, page) => { await sheets.camera(p, page); await page.waitForTimeout(500); await drop(page); },
  // Three notices, one with a title of 59 letters (nothing in the made-up house says that much)
  longNotice: async (p, page) => {
    await page.evaluate(() => {
      const bar = 'M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z';
      window.dash.el.stripItems = () => [
        { id: 'a', level: 'alert', icon: bar, title: 'Sample washing machine in the basement needs a grown-up now', detail: 'for 18 min' },
        { id: 'b', level: 'info', icon: bar, title: 'Front door unlocked', detail: 'for 2 min' },
        { id: 'batteries', level: 'info', icon: bar, title: '3 batteries low', detail: 'Lounge sensor' },
      ];
      window.dash.el.requestUpdate();
    });
  },
  // A thermostat with a range, four modes and humidity (none of the made-up ones has them)
  thermoRange: async (p, page) => {
    await page.evaluate(() => {
      const id = Object.keys(window.dash.states).find((k) => k.startsWith('climate.'));
      const { temperature: _t, ...attributes } = window.dash.states[id].attributes;
      window.dash.set({ [id]: { state: 'heat_cool', attributes: { ...attributes, hvac_modes: ['off', 'heat', 'cool', 'heat_cool'], current_humidity: 38, target_temp_low: 20.5, target_temp_high: 24.5, hvac_action: 'heating' } } });
    });
  },
  manageScrolled: async (p, page) => { await sheets.manageTable(p, page); await p.locator('dash-modal .ch-scroll').evaluate((el) => { el.scrollLeft = el.scrollWidth; }); },
  resetRow: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal hold-button[label="Hold to reset"]').evaluate((el) => el.scrollIntoView({ block: 'end' })); },
  partArr: partSheet('arr'),
  partArrSteps: partSheet('arr', ['arr']),
  partArrStepsEnd: async (p, page) => { await sheets.partArrSteps(p, page); await p.locator('dash-modal .partsec[data-part=arr] hold-button').evaluate((el) => el.scrollIntoView({ block: 'center' })); },
  partArrNoCheck: async (p, page) => {
    await sheets.partArr(p, page);
    await page.evaluate(() => window.dash.partsStatus(false));
    await p.locator('dash-modal .partsec[data-part=arr] hold-button').evaluate((el) => el.dispatchEvent(new CustomEvent('confirm')));
    await p.locator('dash-modal .partsec[data-part=arr][data-view=failed]').waitFor();
  },
  arrRows: async (p) => { await sheets.settings(p); await p.locator('dash-modal .arrconn').first().evaluate((el) => el.previousElementSibling.scrollIntoView()); },
  arrTicked: async (p) => { await sheets.arrRows(p); await p.locator('dash-modal input.arrinsecure.sonarr').check(); await p.locator('dash-modal .arrst.ok').first().waitFor(); },
  arrOldSwitch: async (p, page) => { await page.evaluate(() => window.dash.set({ 'input_boolean.family_dash_sonarr_insecure': { state: 'on' } })); await sheets.arrRows(p); },
  partChores: partSheet('chores'),
  partChoresEntry: partSheet('chores', ['chores'], ['chores']),
  batteries: (p) => p.locator('button.chip', { hasText: 'batteries' }).click(),
  forecast: (p) => p.locator('section.card.fc').click(),
  event: (p) => p.locator('button.ev', { hasText: 'Swim lessons' }).click(),
  camera: (p) => p.locator('button.cam').first().click(),
  month: (p) => p.getByRole('tab', { name: 'Month' }).click(),
  add: (p) => p.getByRole('button', { name: 'Add event' }).first().click(),
  edit: async (p, page) => { await sheets.event(p); await page.waitForTimeout(400); await p.locator('dash-modal button.editbtn').click(); },
  room: (p) => p.locator('section.room button.rhead').first().click(), // the first room card
  // Settings → People with "Add a person" open and the first one added
  addPerson: async (p, page) => {
    await sheets.settings(p); await page.waitForTimeout(600);
    await p.locator('dash-modal .padd summary').click(); await p.locator('dash-modal .paddbtn').first().click(); await page.waitForTimeout(300);
    await p.locator('dash-modal .personrow').first().evaluate((el) => el.closest('.setlist').previousElementSibling.scrollIntoView());
  },
  hiddenNow: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal .hidlist').evaluate((el) => el.previousElementSibling.scrollIntoView()); },
  ownPin: (p) => p.locator('.adultbar .abtn.own').click(),
  // Add's popover with the kid signed in. Not tvAddPop: it replaces the stored settings, and with them the kids' People list.
  kidAddPop: async (p, page) => {
    await sheets.tv(p, page); await p.locator('button.arradd').click(); await page.waitForTimeout(500);
    await p.locator('dash-modal input.arrq').fill('*'); await p.locator('dash-modal .addsearch button').click(); await page.waitForTimeout(800);
    await p.locator('dash-modal .frow button.addbtn', { hasText: /^\s*Add\s*$/ }).first().click(); await page.waitForTimeout(500);
  },
  // v0.36: the first room card whose chore line names a person
  cardName: (p) => p.locator('section.room .ch-pn').first().evaluate((el) => el.scrollIntoView({ block: 'center' })),
  // v0.36: All chores, with the chores due later and the snoozed ones, so the made-up assigned chores are all on it.
  allChores: async (p, page) => {
    await p.getByRole('tab', { name: /All chores/ }).click(); await page.waitForTimeout(300);
    for (const n of ['Include snoozed', 'Next 30 days']) await p.getByRole('button', { name: n }).click();
    await page.waitForTimeout(300);
  },
  whoDid: async (p, page) => { await sheets.allChores(p, page); await p.locator('[aria-label="Mark Vacuum done"]').first().click(); await page.waitForTimeout(400); },
  photoRow: async (p, page) => { await sheets.allChores(p, page); await p.locator('[aria-label="See how Toilet should look"]').evaluate((el) => el.scrollIntoView({ block: 'center' })); },
  photoSheet: async (p, page) => { await sheets.allChores(p, page); await p.locator('[aria-label="See how Toilet should look"]').click(); await page.waitForTimeout(600); },
  choreEdit: async (p, page) => {
    await sheets.allChores(p, page); await p.locator('[aria-label="Edit Toilet"]').click(); await page.waitForTimeout(600);
    await p.locator('dash-modal .ch-photof').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  },
  manageImport: async (p, page) => {
    await sheets.allChores(p, page); await p.getByRole('button', { name: 'Manage chores' }).click(); await page.waitForTimeout(400);
    const csv = 'Chore,Category,Where,Who,Every (days)\nWater the fern,Cleaning,Whole house,Kai,7\nSweep the porch,Outside,,Nobody Known,14\nBroken row,,,,3\n';
    await p.locator('dash-modal input[aria-label="Import"]').setInputFiles({ name: 'chores.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.waitForTimeout(500);
  },
  manage: async (p, page) => { await p.getByRole('tab', { name: /All chores/ }).click(); await p.getByRole('button', { name: 'Manage chores' }).click(); await page.waitForTimeout(400); },
  manageTable: async (p, page) => { await sheets.manage(p, page); await p.locator('dash-modal thead').evaluate((el) => el.scrollIntoView({ block: 'start' })); },
  manageRow: async (p, page) => {
    await sheets.manage(p, page);
    await p.locator('dash-modal [aria-label="Name of Toilet"]').fill('Toilet, floor, base and hinges, then the mirror and the sink');
    await p.locator('dash-modal tr.ch-rowsave').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  },
  byPerson: async (p, page) => {
    await sheets.allChores(p, page);
    await p.locator('label.ch-sel', { hasText: /^\s*Who/ }).locator('select').selectOption({ label: 'Kai' }); await page.waitForTimeout(300);
  },
  // Signed in, so Who starts on them.
  mine: (p) => p.getByRole('tab', { name: /All chores/ }).click(),
  // An export with a photo (drawn here), one that can't be read, and a name already there.
  importPhotos: async (p, page) => {
    await sheets.manage(p, page);
    const photo = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; return c.toDataURL('image/jpeg', 0.8).split(',')[1]; });
    const row = (name, extra = {}) => ({ name, description: '', category: 'Cleaning', where_kind: 'house', where_name: 'Whole house', where_id: null, reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false, next_due: null, ...extra });
    const file = { format: 'house-chores', version: 1, categories: [], chores: [row('Water the fern', { photo }), row('Sweep the porch', { photo }), row('Sample brush', { photo: 'not a photo' })] };
    await p.locator('dash-modal input[aria-label="Import"]').setInputFiles({ name: 'chores.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await page.waitForTimeout(500);
  },
  reportStreaks: async (p, page) => {
    await p.getByRole('tab', { name: /Chore report/ }).click(); await page.waitForTimeout(600);
    await p.locator('section[aria-label="On time in a row"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  },
  dishwasher: (p) => p.locator('button.tile.appl', { hasText: 'Dishwasher' }).first().click(),
  notices: (p) => p.locator('.strip .smore').click(),
  pin: async (p) => { await p.locator('.grown .gbtn').first().click(); if (await p.locator('dash-modal .adult').count()) await p.locator('dash-modal .adult').first().click(); },
  grownup: async (p, page) => { await page.evaluate(() => window.dash.adult()); }, // as if the first adult typed their PIN
  pinSetup: async (p, page) => {
    await page.evaluate(() => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: `shot-${Date.now()}`, at: Date.now(), forMs: 600000 } }));
    await page.waitForTimeout(300); await sheets.pin(p);
  },
  // Settings → People from its heading, with the choice line open, and its PINs sub-section (I-073)
  settingsPins: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal .personrow').first().evaluate((el) => el.closest('.setlist').previousElementSibling.scrollIntoView()); },
  // v0.41: Kai's More line, its Link line (the same first name is picked), and Kai removed, above Save
  moreLine: async (p, page) => {
    await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal .personrow[data-row="name:Kai"] .pmore').click();
    await p.locator('dash-modal .moreline:popover-open').evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  },
  linkLine: async (p, page) => {
    await sheets.moreLine(p, page); await p.locator('dash-modal .moreline:popover-open .mlink').click(); await page.waitForTimeout(300);
    await p.locator('dash-modal .linkline').evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  },
  removed: async (p, page) => {
    await sheets.moreLine(p, page); await p.locator('dash-modal .moreline:popover-open .mremove').click(); await page.waitForTimeout(300);
    await p.locator('dash-modal .goneline').evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  },
  ownPeople: async (p, page) => { await page.waitForTimeout(300); await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal .ownlist[data-own="people"]').evaluate((el) => el.previousElementSibling.scrollIntoView()); },
  ownHide: async (p, page) => { await page.waitForTimeout(300); await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal .ownlist[data-own="hide"]').evaluate((el) => el.previousElementSibling.scrollIntoView()); },
  pinChoice: async (p, page) => { await sheets.settingsPins(p, page); await p.locator('dash-modal .pinbtn[aria-expanded]').first().click(); await page.waitForTimeout(300); },
  pinsEnd: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(600); await p.locator('dash-modal .pinsaves').evaluate((el) => el.scrollIntoView()); },
  folders: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(1200); await p.locator('dash-modal h4.sub', { hasText: /^Folders$/ }).evaluate((el) => el.scrollIntoView()); },
  tagsOpen: async (p, page) => { await sheets.setTags(p, page); await p.locator('dash-modal .tagmore summary').first().click(); await page.waitForTimeout(300); },
  // v0.37: the Media side column from its top, and scrolled to its end (on a phone it is under the posters)
  sideTop: async (p, page) => { await sheets.tv(p, page); await p.locator('.libside').evaluate((el) => { if (getComputedStyle(el).position === 'static') el.scrollIntoView(); }); },
  sideEnd: async (p, page) => { await sheets.tv(p, page); await page.evaluate(() => scrollTo(0, 400)); await p.locator('.libside').evaluate((el) => { el.scrollTop = el.scrollHeight; if (getComputedStyle(el).position === 'static') scrollTo(0, document.documentElement.scrollHeight); }); },
  // v0.39: the screen offline after the library has loaded; Home Assistant disconnected.
  tvOffline: async (p, page) => { await sheets.tv(p, page); await page.evaluate(() => { window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }); },
  disconnect: (p, page) => page.evaluate(() => window.dash.socket(false)),
  kidPad: (p) => p.locator('.grown .gbtn').click(), // who's unlocking: grown-ups, then the PIN kids
  installer: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(400); await p.locator('dash-modal .instline').evaluate((el) => el.scrollIntoView({ block: 'center' })); },
  // The restart notice on Now; a house with more urgent notices has it behind "+N more".
  restartNow: async (p) => { if (!await p.locator('.strip .chip:not(.smore)', { hasText: 'to finish the update' }).count()) await p.locator('.strip .smore').click(); },
  // Hold to restart, held for real, then the line that says Home Assistant is restarting.
  restarting: async (p, page) => {
    await sheets.restartNow(p); await page.waitForTimeout(500);
    await p.locator('.chip', { hasText: 'to finish the update' }).locator('hold-button button').last().hover();
    await page.mouse.down(); await page.waitForTimeout(1500); await page.mouse.up(); await page.waitForTimeout(800);
  },
  settings: async (p) => { const g = p.locator('nav.rail button.gear'); if (await g.isVisible()) await g.click(); else await p.locator('button.setlink').click(); },
  settingsKiosk: async (p, page) => {
    await p.locator('.grown .gbtn').first().click(); await page.waitForTimeout(300);
    if (await p.locator('dash-modal .adult').count()) await p.locator('dash-modal .adult').first().click();
    for (const d of '2580') await p.locator(`dash-modal .key[aria-label="${d}"]`).click();
    await page.waitForTimeout(600); await p.locator('nav.rail button.gear').click();
  },
  grownupNow: async (p, page) => { await sheets.grownup(p, page); await page.evaluate(() => window.dash.el.go('now')); },
  pins: async (p, page) => { await sheets.grownup(p, page); await page.waitForTimeout(300); await p.locator('.adultbar .abtn', { hasText: 'PINs' }).click(); },
  updates: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(400); await p.locator('dash-modal .updcheck').click(); await page.waitForTimeout(700); },
  settingsArr: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(400); await p.locator('dash-modal button.arrtest').first().click(); await page.waitForTimeout(700); await p.locator('dash-modal .arrconn').first().scrollIntoViewIfNeeded(); },
  tv: async (p, page) => { await page.evaluate(() => window.dash.el.go('media')); await page.waitForTimeout(700); await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await page.waitForTimeout(700); },
  tvAdd: async (p, page) => { await page.evaluate(() => window.dash.sysSet('family-dash-settings', { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7, tags: { '1': { name: 'Auto Download', mode: 'optional' }, '2': { name: 'Kids', mode: 'preselect' }, '5': { name: 'Upgrade', mode: 'always' } } }, radarr: {} } })); await sheets.tv(p, page); await p.locator('button.arradd').click(); await page.waitForTimeout(400); await p.locator('dash-modal input.arrq').fill('*'); await p.locator('dash-modal .addsearch button').click(); await page.waitForTimeout(900); },
  // The results, then a result's Add: its popover (For, episodes, quality, tags).
  tvAddPop: async (p, page) => { await sheets.tvAdd(p, page); await p.locator('dash-modal .frow', { hasText: 'Garden Gnome' }).locator('button.addbtn').click(); await page.waitForTimeout(500); },
  // Kid-safe with 4K picked: 🔒 on 4K and on Add (a grown-up's PIN at Add).
  tvAddPopKid: async (p, page) => { await sheets.tvAddPop(p, page); await p.locator('#addpop .seg.qual button.q4k').click(); await page.waitForTimeout(300); },
  // A search, then A–Z with a letter tapped (the strip, the search bar, the dimmed letters).
  tvAz: async (p, page) => {
    await sheets.tv(p, page); await p.locator('input.libq').fill('the'); await page.waitForTimeout(300);
    const b = await p.locator('.azstrip button[aria-label="Jump to Q"]').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(400);
  },
  setQuality: async (p, page) => { await page.evaluate(() => window.dash.sysSet('family-dash-settings', { arr: { quality: 'hd', sonarr: { sd: 8, hd: 4, uhd: 7 }, radarr: { hd: 1 } } })); await sheets.settings(p); await page.waitForTimeout(1200); await p.locator('dash-modal .qualtab').scrollIntoViewIfNeeded(); },
  setTags: async (p, page) => { await page.evaluate(() => window.dash.sysSet('family-dash-settings', { arr: { quality: 'hd', sonarr: { tags: { '1': { name: 'Auto Download', mode: 'always' }, '2': { name: 'Kids', mode: 'preselect' } } }, radarr: {} } })); await sheets.settings(p); await page.waitForTimeout(1200); await p.locator('dash-modal h4.sub', { hasText: 'Tags on Add' }).evaluate((el) => el.scrollIntoView()); },
  setFolders: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(1200); await p.locator('dash-modal .foldtab:not(.qualtab)').scrollIntoViewIfNeeded(); },
  // With the quality table and named tags: the Quality row, the who chip and the tag chips show.
  tvShowQ: async (p, page) => { await page.evaluate(() => window.dash.sysSet('family-dash-settings', { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7, tags: { '1': { name: 'Auto Download', mode: 'optional' }, '2': { name: 'Kids', mode: 'preselect' } } }, radarr: { hd: 1, uhd: 5 } } })); await sheets.tv(p, page); await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await page.waitForTimeout(1000); },
  mvFox: async (p, page) => { await sheets.mvTab(p, page); await p.locator('button.poster', { hasText: 'Clockwork Fox' }).click(); await page.waitForTimeout(1000); },
  mvShow: async (p, page) => { await page.evaluate(() => window.dash.el.go('media')); await page.waitForTimeout(700); await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await page.waitForTimeout(700); await p.locator('button.poster', { hasText: 'Sea of Lanterns' }).click(); await page.waitForTimeout(1000); },
  // v0.24: Delete on the first show or movie of the list (any title: the mock's are made up); the confirm row; the movie's page.
  delShow: async (p, page) => { await sheets.tv(p, page); await p.locator('button.poster').first().click(); await page.waitForTimeout(1000); },
  delShowConfirm: async (p, page) => { await sheets.delShow(p, page); await p.locator('dash-modal button.delshow').click(); await page.waitForTimeout(500); },
  delMovie: async (p, page) => { await page.evaluate(() => window.dash.el.go('media')); await page.waitForTimeout(700); await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await page.waitForTimeout(700); await p.locator('button.poster').first().click(); await page.waitForTimeout(1000); },
  // v0.29: Watching (the switch is shared by both tabs), then Add (Movies) with its results and their Preview buttons
  tvWatchOn: (p, page) => sheets.tv(p, page),
  tvWatchOff: async (p, page) => { await sheets.tv(p, page); await p.locator('button.watching').click(); await page.waitForTimeout(500); },
  mvTab: async (p, page) => { await page.evaluate(() => window.dash.el.go('media')); await page.waitForTimeout(700); await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await page.waitForTimeout(700); },
  mvWatchOn: (p, page) => sheets.mvTab(p, page),
  mvWatchOff: async (p, page) => { await sheets.mvTab(p, page); await p.locator('button.watching').click(); await page.waitForTimeout(500); },
  mvAddPreview: async (p, page) => {
    await sheets.mvTab(p, page); await p.locator('button.arradd').click(); await page.waitForTimeout(500);
    await p.locator('dash-modal input.arrq').fill('*'); await p.locator('dash-modal .addsearch button').click(); await page.waitForTimeout(800);
  },
  mvAddPreviewOpen: async (p, page) => { await sheets.mvAddPreview(p, page); await p.locator('dash-modal .previewbtn:enabled').first().click(); await page.waitForTimeout(900); },
  mvAddPreviewDown: async (p, page) => {
    await sheets.mvAddPreview(p, page);
    await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); }); await page.waitForTimeout(500);
  },
  mvPreview: async (p, page) => { await sheets.mvShow(p, page); await p.locator('.previewbtn').click(); await page.waitForTimeout(900); },
  mvShowLocked: async (p, page) => { await page.evaluate(() => window.dash.el.go('media')); await page.waitForTimeout(700); await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await page.waitForTimeout(700); await p.locator('button.poster', { hasText: 'Under the Old Oak' }).click(); await page.waitForTimeout(1000); },
  setPreviews: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(1200); await p.locator('dash-modal input.arrpreview').scrollIntoViewIfNeeded(); },
  tvShow: async (p, page) => { await sheets.tv(p, page); await p.locator('button.poster', { hasText: 'Harbor Lights' }).click(); await page.waitForTimeout(1000); },
  // v0.32. On the phone the side column is under the posters.
  markedSide: async (p, page) => { await sheets.tv(p, page); await p.locator('button.markedbtn').scrollIntoViewIfNeeded(); },
  markedSheet: async (p, page) => { await sheets.tv(p, page); await p.locator('button.markedbtn').click(); await page.waitForTimeout(800); },
  missUnwatched: async (p, page) => { await sheets.tv(p, page); await p.locator('button.missonly').click(); await p.locator('button.watching').click(); await page.waitForTimeout(500); },
  findMore: async (p, page) => { await sheets.tv(p, page); await p.locator('input.libq').fill('paper boats'); await page.waitForTimeout(500); },
  showDl: async (p, page) => { await sheets.tv(p, page); await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await page.waitForTimeout(1000); },
  showDlConfirm: async (p, page) => { await sheets.showDl(p, page); await p.locator('dash-modal .showdl button.qrepl').click(); await page.waitForTimeout(500); },
  settingsArt: async (p, page) => { await sheets.settings(p); await page.waitForTimeout(400); await p.locator('dash-modal select.artstyle').selectOption('custom'); await page.waitForTimeout(200); await p.locator('dash-modal select.artfit').scrollIntoViewIfNeeded(); },
  artCover: async (p, page) => {
    await page.evaluate(() => { const all = JSON.parse(localStorage.getItem('mock-system-data')); window.dash.sysSet('family-dash-settings', { ...all['family-dash-settings'], art: { ...all['family-dash-settings'].art, fit: 'cover' } }); });
  },
  sleep: (p) => p.locator('nav.rail button.sleep').click(),
  thermostat: async (p) => { const c = p.locator('.warm button.wcell').first(); await c.scrollIntoViewIfNeeded(); await c.click(); },
  // Mid-slide: the live level and the big %, finger still down.
  dimming: async (p, page) => {
    const b = await p.locator('.lights-grid button.tile.light:has(small.num)').first().boundingBox(); // the first dimmable light that is on
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
    for (let i = 1; i <= 6; i++) { await page.mouse.move(b.x + b.width / 2 - i * 8, b.y + b.height / 2); await page.waitForTimeout(30); }
  },
  device: async (p, page) => {
    const t = p.locator('.lights-grid button.tile.light:has(small.num)').first();
    await t.scrollIntoViewIfNeeded();
    const b = await t.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
  },
};

const picked = pickShots(shots, only);
if (!picked.length) { console.error(`shots: no shot has “${only}” in its name`); process.exit(2); }

// Does the dev server know the header? An older one ignores it and serves its default set.
{
  let res;
  try { res = await fetch(base + 'fixtures/states.json', { headers: { 'x-dash-fixtures': set } }); }
  catch { console.error(`shots: no dev server at ${base}. Run npm run dev first.`); process.exit(2); }
  if (res.status !== 200 || res.headers.get('x-dash-fixtures') !== set) {
    console.error(house && res.headers.get('x-dash-fixtures') === 'house'
      ? 'shots: no house snapshot: copy fixtures/ in from hass-dash-ops (CLAUDE.md)'
      : 'shots: restart npm run dev: it predates the fixtures header');
    process.exit(2);
  }
}

mkdirSync('shots', { recursive: true });
const browser = await chromium.launch();

/** One shot on its own page. Returns { results: [line], errors } for the pool to merge in list order. */
async function shoot([name, w, h, qs, sheet]) {
  const errors = [];
  let page;
  try {
    page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
    // Only fixture requests gain the header: a custom header on an outside host would force a CORS preflight.
    await page.route(`${base}fixtures/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-dash-fixtures': set } }));
    // Made-up posters for the made-up library (?arr=1): plain colour fields.
    await page.route('https://posters.example/**', (r) => { const n = Number(/(\d+)\.svg/.exec(r.request().url())?.[1] ?? 0);
      r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="hsl(${(n * 47) % 360} 30% 42%)"/><circle cx="100" cy="120" r="54" fill="hsl(${(n * 47 + 160) % 360} 40% 70%)"/></svg>` }); });
    await page.goto(base + qs + (qs.includes('house=') ? '' : '&house=sample'), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    if (sheet) { await sheets[sheet](page.locator('family-dash-panel'), page); await page.waitForTimeout(qs.includes('cams=') ? 1500 : 700); }
    const overflow = await page.evaluate(() => {
      const host = document.querySelector('family-dash-panel');
      return { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight, host: !!host };
    });
    await page.screenshot({ path: `shots/${name}.png`, fullPage: !name.startsWith('phone') && !sheet });
    if (name.startsWith('tablet-real-now') && overflow.scrollH > overflow.h) errors.push(`${name}: Now scrolls at ${w}×${h}`);
    return { line: `${name} ${JSON.stringify(overflow)}`, errors };
  } catch (e) {
    errors.push(`${name}: ${String(e?.message ?? e).split('\n')[0]}`);
    return { line: `${name} failed`, errors };
  } finally { await page?.close().catch(() => { /* already closed */ }); }
}

console.log(`shots: fixtures ${set}, ${workers} worker${workers === 1 ? '' : 's'}, scale ${scale}`);
const started = Date.now();
const done = await runPool(picked, workers, shoot);
await browser.close();
for (const d of done) console.log(d.line);
const errors = done.flatMap((d) => d.errors);
if (errors.length) { console.log('ERRORS:\n' + errors.join('\n')); process.exitCode = 1; }
console.log(`shots: ${picked.length} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
