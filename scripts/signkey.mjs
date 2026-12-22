// The release signing key, derived from a passphrase only its owner knows.
// Same passphrase -> same key, always: nothing to store or back up. The salt and
// cost below are fixed forever; changing them would change the key.
import { createPrivateKey, createPublicKey, scryptSync, sign, verify } from 'node:crypto';

const SALT = 'family-dash/release-signing/v1';
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 512 * 1024 * 1024 }; // ~128 MB, about a second

export function keyFromPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 20) throw new Error('Passphrase too short: use 6+ random words.');
  const seed = scryptSync(passphrase.normalize('NFKC'), SALT, 32, COST);
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]);
  const privateKey = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  const raw = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-32);
  return { privateKey, publicKey: raw.toString('base64') };
}

/** The two signed files. Each has its own kind, so neither signature can stand in for the other. */
export const DASH = 'family-dash';
export const HA_FILES = 'family-dash-ha';

/** What gets signed: the kind, the version and the file's SHA-256, so a signature can't be reused for another version.
 *  deploy/update.py builds the same text. dash.js keeps the kind that updaters already installed expect. */
export const message = (version, sha256hex, kind = DASH) => Buffer.from(`${kind}\n${version}\n${sha256hex}\n`);

export const signRelease = (privateKey, version, sha, kind = DASH) => sign(null, message(version, sha, kind), privateKey).toString('base64');

export function verifyRelease(publicKeyB64, version, sha, sigB64, kind = DASH) {
  const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyB64, 'base64')]);
  return verify(null, message(version, sha, kind), { key: spki, format: 'der', type: 'spki' }, Buffer.from(sigB64, 'base64'));
}
