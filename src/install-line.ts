// The installer line Settings shows, ready to copy (I-021, one line since I-063): the command and why to run it now.
// Pure, so test/install-line.test.ts covers it. The dashboard looks at what is there (the loader, the TV & Movies calls, the chores
// snapshot, the marker sensor), not at version numbers, so a release that changes only its number never asks for a run.
import type { FilesState } from './updater.ts';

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
  /** A newer release is ready to install. */
  updateReady: boolean;
  /** Home Assistant's own files (updater.ts). */
  files: FilesState;
}

export interface InstallLine { cmd: string; why: string; /** Something needs this run, not only the release notes. */ needed: boolean }

/** What a command pins: the commit (a tag can be moved, a commit can't; DEPLOY §3c), else the version's tag (a local build). */
export const installRef = (commit: string, version: string): string => (/^[0-9a-f]{40}$/i.test(commit) ? commit : version.replace(/-dev$/, ''));

/** With no flag the run updates every part that is installed; `--arr` adds TV & Movies for the first time. */
export function installCmd(f: Pick<InstallFacts, 'repo' | 'pubkey' | 'commit' | 'version'>, flag: '' | '--arr' = ''): string {
  const ref = installRef(f.commit, f.version);
  return `curl -fsSL https://raw.githubusercontent.com/${f.repo}/${ref}/install.sh | bash -s -- ${flag ? `${flag} ` : ''}${f.repo} ${f.pubkey} ${ref}`;
}

/** The first reason that is true. */
export function installLine(f: InstallFacts): InstallLine {
  const [why, needed] = f.updateReady ? ['Install the update first. This line can change with it.', false] as const
    : f.files === 'old' ? ['Run this one more time. After that, Hold to update does everything.', true] as const
      : f.files === 'other' ? ['The dashboard and its files in Home Assistant don’t match. Run this one.', true] as const
        : f.arr === 'old' || f.chores === 'old' ? ['Run this one: some files in Home Assistant are out of date.', true] as const
          : f.loader !== 2 ? ['This screen has an old copy of a file. Tap the version number, bottom right. Still here? Run this one.', true] as const
          : ['Only run this when the release notes say so.', false] as const;
  return { cmd: installCmd(f), why, needed };
}
