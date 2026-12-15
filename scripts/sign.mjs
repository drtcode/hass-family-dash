// Sign a release on your own computer. The passphrase is typed here and never
// stored, sent or logged.
//   npm run sign -- --pubkey            print the public key (goes in deploy/updater.json)
//   npm run sign -- v0.3.0              sign that GitHub release's dash.js and upload dash.js.sig (needs `gh`)
//   npm run sign -- v0.3.0 --file dist/dash.js --out dash.js.sig     sign a local file, no upload
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyFromPassphrase, signRelease as signWithKey, verifyRelease } from './signkey.mjs';

const opts = (args) => (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

function ask(prompt) {
  // Tests may pass FAMILY_DASH_PASSPHRASE. Don't use it for real signing: it would sit in your shell history.
  if (process.env.FAMILY_DASH_PASSPHRASE) return Promise.resolve(process.env.FAMILY_DASH_PASSPHRASE);
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return reject(new Error('Run this in a terminal, so the passphrase can be typed hidden.'));
    stdout.write(prompt);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let s = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); stdout.write('\n'); return resolve(s); }
        if (c === '\u0003') { stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1); else s += c;
      }
    };
    stdin.on('data', onData);
  });
}

const readCfg = () => (existsSync('deploy/updater.json') ? JSON.parse(readFileSync('deploy/updater.json', 'utf8')) : {});

/** Sign a release (vX.Y.Z): download its dash.js, ask for the passphrase, sign and upload dash.js.sig.
 *  `args` are the CLI extras (--file, --out, --no-upload). Used by `npm run sign` and `npm run release`. */
export async function signTag(version, args = []) {
  const opt = opts(args);
  const cfg = readCfg();
  if (!/^v\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Usage: npm run sign -- vX.Y.Z  (or --pubkey)');
  if (!cfg.pubkey) throw new Error('deploy/updater.json needs "pubkey" (npm run sign -- --pubkey).');

  let file;
  if (opt('--file')) file = readFileSync(opt('--file'));
  else {
    if (!cfg.repo) throw new Error('deploy/updater.json needs "repo": "owner/name".');
    const url = `https://github.com/${cfg.repo}/releases/download/${version}/dash.js`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Couldn't download ${url}: ${r.status}`);
    file = Buffer.from(await r.arrayBuffer());
  }
  const sha = createHash('sha256').update(file).digest('hex');
  console.log(`${version} dash.js sha256 ${sha}`);

  const { privateKey, publicKey } = keyFromPassphrase(await ask('Passphrase: '));
  if (publicKey !== cfg.pubkey) throw new Error('That passphrase doesn\'t match the public key in deploy/updater.json (typo?). Nothing signed.');
  const sig = signWithKey(privateKey, version, sha);
  if (!verifyRelease(cfg.pubkey, version, sha, sig)) throw new Error('Self-check failed.');

  const out = opt('--out') ?? 'dist/dash.js.sig';
  mkdirSync(dirname(out), { recursive: true }); // a fresh clone has no dist/
  writeFileSync(out, sig + '\n');
  console.log(`Signed: ${out}`);
  if (!opt('--file') && !args.includes('--no-upload')) {
    execFileSync('gh', ['release', 'upload', version, out, '--clobber', '--repo', cfg.repo], { stdio: 'inherit' });
    console.log('Uploaded. Home Assistant will offer the update within 6 hours.');
  }
}

async function cli(args) {
  if (args[0] === '--pubkey') {
    const a = await ask('Passphrase: ');
    const b = process.env.FAMILY_DASH_PASSPHRASE ? a : await ask('Again: ');
    if (a !== b) throw new Error('The two passphrases differ.');
    console.log(keyFromPassphrase(a).publicKey);
    return;
  }
  await signTag(args[0], args.slice(1));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli(process.argv.slice(2));
