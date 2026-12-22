// The installer lines Settings shows, ready to copy (I-021): which lines this house has, the command for each, and why one is needed now.
// Pure, so test/install-line.test.ts covers it. The dashboard looks at what is there (the loader, the TV & Movies calls, the chores
// snapshot), not at version numbers, so a release that changes only its number never asks for a run.

export type InstallId = 'dash' | 'arr' | 'chores';

export interface InstallFacts {
  repo: string;
  pubkey: string;
  /** The commit the running dash.js was built from; '' in a local build. */
  commit: string;
  version: string;
  /** window.__FD_LOADER__: 2 is the caching loader. */
  loader: unknown;
  /** 'old': an installed app lacks calls this dashboard makes. */
  arr: 'absent' | 'old' | 'ok';
  /** 'unknown': House chores is loaded but hasn't answered yet. 'old': its snapshot has no `boot` (before v0.31.1). */
  chores: 'absent' | 'unknown' | 'old' | 'ok';
}

export interface InstallLine { id: InstallId; label: string; cmd: string; need: string }

/** What a command pins: the commit (a tag can be moved, a commit can't; DEPLOY §3c), else the version's tag (a local build). */
export const installRef = (commit: string, version: string): string => (/^[0-9a-f]{40}$/i.test(commit) ? commit : version.replace(/-dev$/, ''));

export function installCmd(f: Pick<InstallFacts, 'repo' | 'pubkey' | 'commit' | 'version'>, flag: '' | '--arr' | '--chores'): string {
  const ref = installRef(f.commit, f.version);
  return `curl -fsSL https://raw.githubusercontent.com/${f.repo}/${ref}/install.sh | bash -s -- ${flag ? `${flag} ` : ''}${f.repo} ${f.pubkey} ${ref}`;
}

export function installLines(f: InstallFacts): InstallLine[] {
  const lines: InstallLine[] = [{ id: 'dash', label: 'Dashboard', cmd: installCmd(f, ''),
    need: f.loader === 2 ? '' : 'Run this one to turn on caching: this screen still loads the dashboard the old way.' }];
  if (f.arr !== 'absent') lines.push({ id: 'arr', label: 'TV & Movies', cmd: installCmd(f, '--arr'),
    need: f.arr === 'old' ? 'Run this one to get the latest TV & Movies features.' : '' });
  if (f.chores !== 'absent') lines.push({ id: 'chores', label: 'House chores', cmd: installCmd(f, '--chores'),
    need: f.chores === 'old' ? 'Run this one to update House chores: this dashboard needs a newer one.' : '' });
  return lines;
}
