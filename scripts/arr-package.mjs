// Writes deploy/family_dash_arr.yaml: the fixed Sonarr/Radarr rest_commands (TV & Movies, DEPLOY.md §3b).
// One list below; every call also gets an `_insecure` twin (verify_ssl: false) for self-signed HTTPS.
// `node scripts/arr-package.mjs` rewrites the file; `--check` fails when it's out of date (npm test runs that).
// It also keeps deploy/arr.hash: one `vX.Y.Z <hash>` line per package version whose YAML changed (sha256, first 12 hex).
// test/docs.test.ts reads it: a changed package needs "Run the `--arr` installer line again" in the CHANGELOG.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('../deploy/family_dash_arr.yaml', import.meta.url);
const HASHES = new URL('../deploy/arr.hash', import.meta.url);
const PKG = new URL('../package.json', import.meta.url);
const ADDR = `'^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/(?![.]+(/|$))[A-Za-z0-9._~-]+)*$'`;
const url = (app, path) => `"{% set u = states('input_text.family_dash_${app}_url') | trim | regex_replace('/+$', '') %}{{ u if u is match(${ADDR}) else 'invalid:' }}${path}"`;

/** [app, name, method, path, payload?, timeout?] */
const CALLS = [
  ['sonarr', 'status', 'get', '/api/v3/system/status'],
  ['sonarr', 'series', 'get', '/api/v3/series', '', 20],
  ['sonarr', 'episodes', 'get', '/api/v3/episode?seriesId={{ series_id | int(0) }}', '', 20],
  ['sonarr', 'queue', 'get', '/api/v3/queue?pageSize=500&includeSeries=true&includeEpisode=true', '', 20],
  ['sonarr', 'missing', 'get', '/api/v3/wanted/missing?pageSize=500&includeSeries=true&monitored=true', '', 20],
  ['sonarr', 'profiles', 'get', '/api/v3/qualityprofile'],
  ['sonarr', 'search_missing', 'post', '/api/v3/command', '{"name": "MissingEpisodeSearch"}'],
  ['sonarr', 'series_search', 'post', '/api/v3/command', '{"name": "SeriesSearch", "seriesId": {{ series_id | int(0) }}}'],
  ['sonarr', 'episode_search', 'post', '/api/v3/command',
    '{"name": "EpisodeSearch", "episodeIds": {{ (episode_ids if episode_ids is iterable and episode_ids is not string else []) | map("int") | select(">", 0) | list | to_json }}}'],
  // v0.19: add a show (with a library folder and tags), its quality; the folders and tags to pick from
  ['sonarr', 'lookup', 'get', '/api/v3/series/lookup?term={{ (term | string)[:100] | urlencode }}', '', 30],
  ['sonarr', 'rootfolders', 'get', '/api/v3/rootfolder'],
  ['sonarr', 'add', 'post', '/api/v3/series',
    '{"tvdbId": {{ tvdb_id | int(0) }}, "title": {{ (title | string)[:200] | to_json }}, "qualityProfileId": {{ profile_id | int(0) }}, "rootFolderPath": {{ (root | string)[:255] | to_json }}, "monitored": true, "seasonFolder": true, "tags": {{ (tags if tags is iterable and tags is not string else []) | map("int") | select(">", 0) | list | to_json }}, "addOptions": { "monitor": {{ (monitor if monitor in ["firstSeason", "future", "all"] else "firstSeason") | to_json }}, "searchForMissingEpisodes": {{ (monitor != "future") | to_json }} } }', 30],
  ['sonarr', 'tags', 'get', '/api/v3/tag'],
  ['sonarr', 'set_profile', 'put', '/api/v3/series/editor', '{"seriesIds": [{{ series_id | int(0) }}], "qualityProfileId": {{ profile_id | int(0) }}}'],
  // v0.22: Watching. A season = its flag (future episodes) + its existing episodes; never the series flag.
  ['sonarr', 'set_season', 'post', '/api/v3/seasonpass',
    '{"series": [{"id": {{ series_id | int(0) }}, "seasons": {{ [{"seasonNumber": season | int(0), "monitored": monitored is sameas true}] | selectattr("seasonNumber", ">", 0) | list | to_json }}}]}'],
  ['sonarr', 'set_episodes', 'put', '/api/v3/episode/monitor',
    '{"episodeIds": {{ (episode_ids if episode_ids is iterable and episode_ids is not string else []) | map("int") | select(">", 0) | list | to_json }}, "monitored": {{ (monitored is sameas true) | to_json }}}'],
  // v0.24: Delete = mark for delete. Make the "delete" tag (the label is fixed here), then add it to one show.
  // mark_delete's applyTags is always "add": it removes and replaces no tag. Undo (below) removes one tag. Nothing is ever deleted.
  ['sonarr', 'make_delete_tag', 'post', '/api/v3/tag', '{"label": "delete"}'],
  ['sonarr', 'mark_delete', 'put', '/api/v3/series/editor',
    '{"seriesIds": [{{ series_id | int(0) }}], "tags": {{ [tag_id] | map("int") | select(">", 0) | list | to_json }}, "applyTags": "add"}'],
  // v0.32: Undo Delete. Takes that one tag off one show; the dashboard only ever sends the "delete" tag's id. The show itself is untouched.
  ['sonarr', 'undo_delete', 'put', '/api/v3/series/editor',
    '{"seriesIds": [{{ series_id | int(0) }}], "tags": {{ [tag_id] | map("int") | select(">", 0) | list | to_json }}, "applyTags": "remove"}'],
  // v0.30: Replace. Removes one download from the download client, blocklists that copy and searches for another
  // ("Blocklist and Search" in the app). The queue id is a whole number; a bad one sends /queue/0, which the app refuses.
  // The only DELETE in this package. Nothing in the library (no show, movie or file) is deleted.
  ['sonarr', 'replace', 'delete', '/api/v3/queue/{{ queue_id | int(0) }}?removeFromClient=true&blocklist=true&skipRedownload=false'],

  ['radarr', 'status', 'get', '/api/v3/system/status'],
  ['radarr', 'movies', 'get', '/api/v3/movie', '', 20],
  ['radarr', 'queue', 'get', '/api/v3/queue?pageSize=500&includeMovie=true', '', 20],
  ['radarr', 'profiles', 'get', '/api/v3/qualityprofile'],
  ['radarr', 'search_missing', 'post', '/api/v3/command', '{"name": "MissingMoviesSearch"}'],
  ['radarr', 'movie_search', 'post', '/api/v3/command', '{"name": "MoviesSearch", "movieIds": [{{ movie_id | int(0) }}]}'],
  ['radarr', 'lookup', 'get', '/api/v3/movie/lookup?term={{ (term | string)[:100] | urlencode }}', '', 30],
  ['radarr', 'rootfolders', 'get', '/api/v3/rootfolder'],
  ['radarr', 'add', 'post', '/api/v3/movie',
    '{"tmdbId": {{ tmdb_id | int(0) }}, "title": {{ (title | string)[:200] | to_json }}, "qualityProfileId": {{ profile_id | int(0) }}, "rootFolderPath": {{ (root | string)[:255] | to_json }}, "monitored": true, "tags": {{ (tags if tags is iterable and tags is not string else []) | map("int") | select(">", 0) | list | to_json }}, "minimumAvailability": {{ ("announced" if when == "now" else "released") | to_json }}, "addOptions": { "searchForMovie": true } }', 30],
  ['radarr', 'tags', 'get', '/api/v3/tag'],
  ['radarr', 'set_profile', 'put', '/api/v3/movie/editor', '{"movieIds": [{{ movie_id | int(0) }}], "qualityProfileId": {{ profile_id | int(0) }}}'],
  // v0.22: Watching a movie = its flag.
  ['radarr', 'set_monitored', 'put', '/api/v3/movie/editor', '{"movieIds": [{{ movie_id | int(0) }}], "monitored": {{ (monitored is sameas true) | to_json }}}'],
  // v0.24: Delete = mark for delete (as for Sonarr above).
  ['radarr', 'make_delete_tag', 'post', '/api/v3/tag', '{"label": "delete"}'],
  ['radarr', 'mark_delete', 'put', '/api/v3/movie/editor',
    '{"movieIds": [{{ movie_id | int(0) }}], "tags": {{ [tag_id] | map("int") | select(">", 0) | list | to_json }}, "applyTags": "add"}'],
  // v0.32: Undo Delete (as for Sonarr above).
  ['radarr', 'undo_delete', 'put', '/api/v3/movie/editor',
    '{"movieIds": [{{ movie_id | int(0) }}], "tags": {{ [tag_id] | map("int") | select(">", 0) | list | to_json }}, "applyTags": "remove"}'],
  // v0.30: Replace (as for Sonarr above).
  ['radarr', 'replace', 'delete', '/api/v3/queue/{{ queue_id | int(0) }}?removeFromClient=true&blocklist=true&skipRedownload=false'],
];

const block = ([app, name, method, path, payload = '', timeout], twin) => [
  `  family_dash_${app}_${name}${twin ? '_insecure' : ''}:`,
  `    url: ${url(app, path)}`,
  `    method: ${method}`,
  `    headers: { X-Api-Key: !secret ${app}_api_key }`,
  ...(payload ? ['    content_type: application/json', `    payload: '${payload.replaceAll("'", "''")}'`] : []),
  ...(timeout ? [`    timeout: ${timeout}`] : []),
  ...(twin ? ['    verify_ssl: false'] : []),
].join('\n');

const HEAD = `# Family dashboard: TV & Movies (Sonarr, Radarr). Optional; installed by \`install.sh --arr\` (DEPLOY.md §3b).
# Re-run \`install.sh --arr\` to pick up a newer version of this file (it isn't delivered by the signed updater).
# Generated by scripts/arr-package.mjs: edit that, not this.
#
# - Addresses: set in the dashboard (Settings → Movies & TV, admins); stored in the two input_text helpers below.
#   Only http(s)://host[:port][/path] is used; anything else leaves the address out, so nothing is sent.
# - API keys: only in secrets.yaml (sonarr_api_key, radarr_api_key). Never in the dashboard, never in the browser.
# - Self-signed HTTPS: each call also has an _insecure twin (verify_ssl: false). The dashboard uses it only while
#   the app's "Accept self-signed certificate" switch (input_boolean below, Settings → Movies & TV) is on.
# - Fixed calls: read, search, add (a fixed body: whole-number ids, a title, a library folder), change a quality
#   profile, watch or unwatch a season or a movie (Sonarr: the season flag and its episodes), mark a show or movie
#   for delete and undo that, replace one download. The dashboard sends a command name and these values.
#   Mark for delete: make the "delete" tag, add one existing tag to one show or movie (the dashboard only ever sends "delete").
#   Undo removes one tag from one show or movie; the dashboard only ever sends "delete". Replace removes one download from the download client and blocklists that copy (the app then
#   looks for another); no show, movie or file in the library is deleted. Any signed-in HA user can call these;
#   the kids' limits are the dashboard's choice (DEPLOY.md §3b).
input_text:
  family_dash_sonarr_url:
    name: Family dash Sonarr address
    max: 255
    icon: mdi:television-classic
  family_dash_radarr_url:
    name: Family dash Radarr address
    max: 255
    icon: mdi:movie-open-outline

input_boolean:
  family_dash_sonarr_insecure:
    name: Family dash Sonarr accepts a self-signed certificate
    icon: mdi:certificate-outline
  family_dash_radarr_insecure:
    name: Family dash Radarr accepts a self-signed certificate
    icon: mdi:certificate-outline

rest_command:
`;

const text = HEAD + [...CALLS.map((c) => block(c, false)), ...CALLS.map((c) => block(c, true))].join('\n') + '\n';
const hash = createHash('sha256').update(text).digest('hex').slice(0, 12);
const lines = existsSync(HASHES) ? readFileSync(HASHES, 'utf8').split('\n').filter((l) => /^v\d+\.\d+\.\d+ [0-9a-f]{12}$/.test(l)) : [];
const last = lines.at(-1)?.split(' ');
if (process.argv.includes('--check')) {
  if (readFileSync(OUT, 'utf8') !== text) { console.error('deploy/family_dash_arr.yaml is out of date: run node scripts/arr-package.mjs'); process.exit(1); }
  if (last?.[1] !== hash) { console.error('deploy/arr.hash is out of date: run node scripts/arr-package.mjs (after bumping package.json)'); process.exit(1); }
} else {
  writeFileSync(OUT, text);
  if (last?.[1] !== hash) {
    // A new package for this version (replacing this version's earlier line, if it changed twice before release).
    const v = `v${JSON.parse(readFileSync(PKG, 'utf8')).version}`;
    const keep = lines.filter((l) => !l.startsWith(`${v} `));
    writeFileSync(HASHES, [...keep, `${v} ${hash}`].join('\n') + '\n');
  }
}
