// Small synchronous browser primitives for the isolated native search bundle.
// Hashing is UTF-8 SHA-256; this module does not authenticate a model or source.
const K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
]);
const rotate = (word, bits) => (word >>> bits) | (word << (32 - bits));

function sha256(bytes) {
  const size = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(size);
  padded.set(bytes); padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(size - 8, Math.floor(bytes.length / 0x20000000), false);
  view.setUint32(size - 4, (bytes.length << 3) >>> 0, false);
  const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < size; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + 4 * i, false);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      const s0 = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3);
      const s1 = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a,b,c,d,e,f,g,z] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25);
      const choice = (e & f) ^ (~e & g);
      const t1 = (z + s1 + choice + K[i] + w[i]) >>> 0;
      const s0 = rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + majority) >>> 0;
      z = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + z) >>> 0;
  }
  return Array.from(h, word => word.toString(16).padStart(8, '0')).join('');
}

export function createHash(algorithm) {
  if (algorithm !== 'sha256') throw new TypeError('Only sha256 is supported');
  const chunks = []; let length = 0, finished = false;
  return {
    update(data) {
      if (finished) throw new Error('Hash already finalized');
      if (typeof data === 'string') data = new TextEncoder().encode(data);
      else if (data instanceof Uint8Array) data = new Uint8Array(data);
      else throw new TypeError('Expected string or Uint8Array');
      chunks.push(data); length += data.length; return this;
    },
    digest(encoding) {
      if (finished) throw new Error('Hash already finalized');
      if (encoding !== 'hex') throw new TypeError('Only hex output is supported');
      finished = true;
      const all = new Uint8Array(length); let offset = 0;
      for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
      return sha256(all);
    },
  };
}

// Supports native snapshots: enumerable own string/symbol properties, arrays,
// unordered Map/Set, ArrayBuffer/views and cycles. Prototypes must match.
// Weak collections, promises and opaque host objects are outside this contract.
export function isDeepStrictEqual(left, right) {
  const activeLeft = [], activeRight = [];
  const bytesEqual = (a, b) => {
    if (a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a.buffer ?? a, a.byteOffset ?? 0, a.byteLength);
    const y = new Uint8Array(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength);
    return x.every((value, i) => value === y[i]);
  };
  function equal(a, b) {
    if (Object.is(a, b)) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object'
        || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    const seenA = activeLeft.indexOf(a), seenB = activeRight.indexOf(b);
    if (seenA !== -1 || seenB !== -1) return seenA === seenB;
    activeLeft.push(a); activeRight.push(b);
    try {
      if (Array.isArray(a) && a.length !== b.length) return false;
      if (a instanceof ArrayBuffer && !bytesEqual(a, b)) return false;
      if (ArrayBuffer.isView(a) && !bytesEqual(a, b)) return false;
      if (a instanceof Date && !Object.is(a.getTime(), b.getTime())) return false;
      if (a instanceof RegExp && (a.source !== b.source || a.flags !== b.flags || a.lastIndex !== b.lastIndex)) return false;
      if (a instanceof Map || a instanceof Set) {
        if (a.size !== b.size) return false;
        const unused = [...b];
        for (const item of a) {
          const at = unused.findIndex(other => a instanceof Map
            ? equal(item[0], other[0]) && equal(item[1], other[1]) : equal(item, other));
          if (at < 0) return false;
          unused.splice(at, 1);
        }
      }
      const keys = obj => [...Object.keys(obj), ...Object.getOwnPropertySymbols(obj)
        .filter(key => Object.prototype.propertyIsEnumerable.call(obj, key))];
      const ak = keys(a), bk = keys(b);
      return ak.length === bk.length && ak.every(key => Object.prototype.propertyIsEnumerable.call(b, key)
        && equal(a[key], b[key]));
    } finally { activeLeft.pop(); activeRight.pop(); }
  }
  return equal(left, right);
}
