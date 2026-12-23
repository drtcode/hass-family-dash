// Advisories for what the project depends on, run by the PR check (.github/workflows/checks.yml).
//   node scripts/audit.mjs
// An advisory in shipped code (`dependencies` in package.json, and what they bring) fails the check. One in a build tool
// only warns: it never reaches a house. No answer from npm warns and passes: an outage isn't an advisory.
// judge() is pure; the rest asks npm.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const answered = (report) => !!report && !report.error && !!report.vulnerabilities;

/** A GitHub annotation: `%` and line breaks are written as it takes them. */
const annotation = (level, text) => `::${level}::${text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`;

/** What npm lists for one package. A `via` that is only a name says the advisory is in that other package. */
const advisories = (report, name) => report.vulnerabilities[name].via.filter((v) => typeof v === 'object');

/** `shipped` and `all`: `npm audit --json` with and without --omit=dev. Gives the annotations and the exit code. */
export function judge(shipped, all) {
  const noAnswer = annotation('warning', 'Couldn\'t check for advisories: npm gave no answer.');
  if (!answered(shipped)) return { lines: [noAnswer], code: 0 };
  const inShipped = Object.keys(shipped.vulnerabilities);
  let errors = inShipped.flatMap((name) => advisories(shipped, name).map((a) => `Advisory in shipped code: ${name} (${a.severity}) ${a.url}`));
  // npm always lists the package that holds the advisory too; should it ever not, the check still fails.
  if (!errors.length) errors = inShipped.map((name) => `Advisory in shipped code: ${name} (${shipped.vulnerabilities[name].severity})`);
  const lines = errors.map((text) => annotation('error', text));
  if (!answered(all)) lines.push(noAnswer);
  else {
    // A package in both reports is shipped.
    const tools = Object.keys(all.vulnerabilities).filter((name) => !inShipped.includes(name)).sort();
    if (tools.length) {
      const urls = [...new Set(tools.flatMap((name) => advisories(all, name).map((a) => a.url)))];
      lines.push(annotation('warning', [`Advisories in build tools: ${tools.join(', ')}`, ...urls, 'Not in shipped code: file an idea.'].join('\n')));
    }
  }
  return { lines, code: errors.length ? 1 : 0 };
}

function report(args) {
  // npm exits 1 when it finds something, so the answer is in what it prints, not in the exit code.
  const r = spawnSync('npm', ['audit', '--json', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
  try { return JSON.parse(r.stdout); } catch { return null; /* no JSON: no answer */ }
}

async function ask(args) {
  const first = report(args);
  if (answered(first)) return first;
  await new Promise((done) => setTimeout(done, 10_000));
  return report(args);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { lines, code } = judge(await ask(['--omit=dev']), await ask([]));
  for (const line of lines) console.log(line);
  if (!lines.length) console.log('No advisories.');
  process.exitCode = code;
}
