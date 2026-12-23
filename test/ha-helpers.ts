// Shared by the signing, updater and installer tests (not a test file itself): a made-up copy of the repo at some
// version, signed releases of it, a local stand-in for GitHub and the Supervisor, and runs of install.sh and update.py.
// The repository name, key and marker are made up.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
// @ts-ignore plain JS module
import { bundle, marker } from '../scripts/ha-files.mjs';
// @ts-ignore plain JS module
import { DASH, HA_FILES, keyFromPassphrase, signRelease } from '../scripts/signkey.mjs';

export const keys = keyFromPassphrase('correct horse battery staple orange lamp');
export const REPO = 'owner/repo';
export const CHORES = 'custom_components/house_chores';

export const temp = (name: string) => mkdtempSync(join(tmpdir(), `fd-${name}-`));
export const put = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
export const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** Every file under a folder, relative, sorted. */
export function walk(dir: string, rel = ''): string[] {
  if (!existsSync(join(dir, rel))) return [];
  return readdirSync(join(dir, rel), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])).sort();
}
/** A folder's files as { name: text }, for "nothing changed" checks. __pycache__ and the updater's own lock don't count. */
export const snapshot = (dir: string): Record<string, string> => Object.fromEntries(
  walk(dir).filter((f) => !f.includes('__pycache__') && f !== 'family_dash/lock').map((f) => [f, readFileSync(join(dir, f), 'utf8')]));

const read = (dir: string) => (path: string) => readFileSync(join(dir, path), 'utf8');
const chores = (dir: string) => () => walk(dir).filter((f) => f.startsWith(`${CHORES}/`));

/** deploy/chores.files and the marker, written again after a test changed a file (as the two scripts do). */
export function seal(dir: string): string {
  put(join(dir, 'deploy/chores.files'), chores(dir)().map((p) => `${sha(read(dir)(p))} ${p}\n`).join(''));
  const now = marker(read(dir));
  const yaml = join(dir, 'deploy/family_dash_updater.yaml');
  writeFileSync(yaml, readFileSync(yaml, 'utf8').replace(/(state: ")[0-9a-f]*(")/, `$1${now}$2`));
  return now;
}

/** A copy of what install.sh and a release take from the repo, at a version. `edit` changes files (path → new text from old). */
export function fakeRepo(version: string, edit: Record<string, (text: string) => string> = {}) {
  const dir = temp('repo');
  for (const f of ['deploy/update.py', 'deploy/family_dash_updater.yaml', 'deploy/family_dash_arr.yaml', 'deploy/loader.js']) put(join(dir, f), readFileSync(f, 'utf8'));
  cpSync(CHORES, join(dir, CHORES), { recursive: true, filter: (from) => !from.includes('__pycache__') });
  put(join(dir, 'package.json'), JSON.stringify({ version: version.slice(1) }));
  for (const [path, change] of Object.entries(edit)) put(join(dir, path), change(existsSync(join(dir, path)) ? read(dir)(path) : ''));
  return { dir, version, marker: seal(dir) };
}

/** The four files a release of that repo has, signed. */
export function release(repo: { dir: string; version: string }, o: { dash?: string; key?: unknown; files?: string } = {}) {
  const dash = o.dash ?? `dash ${repo.version}\n`;
  const files = o.files ?? (bundle(repo.version, read(repo.dir), chores(repo.dir)) as string);
  const sig = (data: string, kind: string) => `${signRelease(o.key ?? keys.privateKey, repo.version, sha(data), kind)}\n`;
  return { 'dash.js': dash, 'dash.js.sig': sig(dash, DASH), 'ha-files.json': files, 'ha-files.json.sig': sig(files, HA_FILES) };
}

export type Files = Record<string, string | Buffer>;
/** Serves `files` by path, else asks `handle`. */
export async function server(files: Files = {}, handle?: (req: IncomingMessage, res: ServerResponse, body: string) => unknown) {
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      const f = files[(req.url ?? '').split('?')[0]];
      if (f !== undefined) { res.writeHead(200); res.end(f); return; }
      if (handle) { await handle(req, res, body); return; }
      res.writeHead(404); res.end();
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  return { url, files, close: () => new Promise<void>((r) => { srv.closeAllConnections(); srv.close(() => r()); }) };
}
/** Puts a release's files where the updater asks for them. */
export const publish = (files: Files, version: string, assets: Files) => { for (const [n, f] of Object.entries(assets)) files[`/${version}/${n}`] = f; };

export function exec(cmd: string, args: string[], env: Record<string, string | undefined>) {
  return new Promise<{ code: number; out: string }>((done) => {
    const p = spawn(cmd, args, { env: { ...process.env, ...env } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => done({ code: code ?? -1, out }));
  });
}

export interface Release {
  tag: string;
  /** The asset names; all four unless said otherwise. */
  assets?: string[];
  draft?: boolean;
  prerelease?: boolean;
  /** The release notes. */
  body?: string;
}

/** What the release page lists, with GitHub's fields in GitHub's order; pretty as GitHub sends it to curl, or compact. */
export const releaseJson = (releases: Release[], compact = false) => JSON.stringify(releases.map((r) => ({
  url: 'https://api.github.com/x', author: { login: 'owner', type: 'User' }, tag_name: r.tag, target_commitish: 'main', name: r.tag,
  draft: r.draft ?? false, prerelease: r.prerelease ?? false,
  assets: (r.assets ?? ['dash.js', 'dash.js.sig', 'ha-files.json', 'ha-files.json.sig']).map((name) => ({ url: 'x', name, label: '' })),
  body: r.body ?? '',
})), null, compact ? undefined : 2);

export const CY = 'homeassistant:\n  packages:\n    family_dash: !include packages/family_dash.yaml\n    family_dash_updater: !include packages/family_dash_updater.yaml\n';

export interface Install {
  /** The house's /config. */
  cfg: string;
  /** Exit codes of `ha core check`, one per call; 0 once they run out. */
  checks?: number[];
  /** What the release page lists, signed unless `assets` says otherwise; null: the page can't be read. */
  releases?: Release[] | null;
  /** The release page as compact JSON. */
  compact?: boolean;
  /** The Supervisor's address; without one the add-on can't call Home Assistant. */
  supervisor?: string;
}

/** Runs the repo's install.sh with RAW = `from`. */
export async function install(from: string, args: string[], o: Install) {
  const dir = temp('ha');
  const ha = join(dir, 'ha');
  put(join(dir, 'api/releases'), releaseJson(o.releases ?? [], o.compact)); // curl drops the query on a file:// address
  put(join(dir, 'checks'), (o.checks ?? []).join('\n'));
  writeFileSync(ha, `#!/bin/sh
echo "ha $*" >> "${dir}/ha.log"
if [ "$1 $2" = "core check" ]; then
  n=$(grep -c 'core check' "${dir}/ha.log"); code=$(sed -n "\${n}p" "${dir}/checks"); exit \${code:-0}
fi
if [ "$1 $2" = "core restart" ]; then
  sed -n 's/^ *state: "\\([0-9a-f]*\\)".*/\\1/p' "${o.cfg}/packages/family_dash_updater.yaml" > "${o.cfg}/loaded"
fi
exit 0
`);
  chmodSync(ha, 0o755);
  const r = await exec('bash', [resolve('install.sh'), ...args], {
    FAMILY_DASH_RAW: `file://${from}`, FAMILY_DASH_API: o.releases === null ? `file://${dir}/none` : `file://${dir}/api`, FAMILY_DASH_CONFIG: o.cfg,
    FAMILY_DASH_HA: ha, FAMILY_DASH_SUPERVISOR: o.supervisor ?? 'http://127.0.0.1:1', FAMILY_DASH_PAUSE: '0', SUPERVISOR_TOKEN: 'x',
    HTTP_PROXY: '', http_proxy: '',
  });
  const log = existsSync(join(dir, 'ha.log')) ? readFileSync(join(dir, 'ha.log'), 'utf8') : '';
  return {
    ...r, log, restarts: (log.match(/core restart/g) ?? []).length, checks: (log.match(/core check/g) ?? []).length,
    read: (f: string) => (existsSync(join(o.cfg, f)) ? readFileSync(join(o.cfg, f), 'utf8') : null),
  };
}

/** A house's /config folder. `files` are written into it. */
export function house(configuration = CY, files: Record<string, string> = {}) {
  const cfg = temp('config');
  put(join(cfg, 'configuration.yaml'), configuration);
  for (const [f, text] of Object.entries(files)) put(join(cfg, f), text);
  return cfg;
}

export const ARGS = [REPO, keys.publicKey, 'v0123456789'];
