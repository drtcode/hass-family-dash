// SHA-256, HMAC-SHA256 and PBKDF2-HMAC-SHA256 in plain JS.
// crypto.subtle only exists on HTTPS pages, and a tablet may reach Home
// Assistant over http://homeassistant.local, so one small code path serves both.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const W = new Uint32Array(64);

function blocks(h: Uint32Array, m: Uint8Array): void {
  for (let off = 0; off < m.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      W[i] = (m[j] << 24) | (m[j + 1] << 16) | (m[j + 2] << 8) | m[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (k + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  }
}

const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

export function sha256(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(msg);
  padded[len] = 0x80;
  const bits = len * 8;
  const n = padded.length;
  padded[n - 5] = (bits / 2 ** 32) >>> 0 & 0xff; // lengths here stay far below 2^32 bytes
  padded[n - 4] = bits >>> 24; padded[n - 3] = bits >>> 16; padded[n - 2] = bits >>> 8; padded[n - 1] = bits;
  const h = new Uint32Array(IV);
  blocks(h, padded);
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { out[i * 4] = h[i] >>> 24; out[i * 4 + 1] = h[i] >>> 16; out[i * 4 + 2] = h[i] >>> 8; out[i * 4 + 3] = h[i]; }
  return out;
}

const concat = (a: Uint8Array, b: Uint8Array) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

export function hmacSha256(key: Uint8Array, msg: Uint8Array): Uint8Array {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  const ipad = k.map((x) => x ^ 0x36), opad = k.map((x) => x ^ 0x5c);
  return sha256(concat(opad, sha256(concat(ipad, msg))));
}

/** One 64-byte block after a keyed state: a 32-byte message, padded for 64 + 32 bytes in all. */
function keyedState(pad: Uint8Array): Uint32Array {
  const h = new Uint32Array(IV);
  blocks(h, pad);
  return h;
}

export function pbkdf2(password: Uint8Array, salt: Uint8Array, iterations: number, length: number): Uint8Array {
  // HMAC's inner and outer key blocks are the same every round: hash them once.
  const k = new Uint8Array(64);
  k.set(password.length > 64 ? sha256(password) : password);
  const inner = keyedState(k.map((x) => x ^ 0x36)), outer = keyedState(k.map((x) => x ^ 0x5c));
  const msg = new Uint8Array(64); // u (32 bytes), 0x80, zeros, length of 96 bytes in bits
  msg[32] = 0x80; msg[62] = 0x03; // 768 bits
  const h = new Uint32Array(8);
  const round = (u: Uint8Array) => {
    for (const st of [inner, outer]) {
      msg.set(u);
      h.set(st);
      blocks(h, msg);
      for (let i = 0; i < 8; i++) { u[i * 4] = h[i] >>> 24; u[i * 4 + 1] = h[i] >>> 16; u[i * 4 + 2] = h[i] >>> 8; u[i * 4 + 3] = h[i]; }
    }
  };
  const out = new Uint8Array(length);
  for (let block = 1, pos = 0; pos < length; block++) {
    const u = hmacSha256(password, concat(salt, new Uint8Array([block >>> 24, block >>> 16, block >>> 8, block])));
    const t = u.slice();
    for (let i = 1; i < iterations; i++) {
      round(u);
      for (let j = 0; j < 32; j++) t[j] ^= u[j];
    }
    out.set(t.subarray(0, Math.min(32, length - pos)), pos);
    pos += 32;
  }
  return out;
}

export const utf8 = (s: string) => new TextEncoder().encode(s);
