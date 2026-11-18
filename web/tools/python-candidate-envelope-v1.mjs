import { createHash } from 'node:crypto';
const check = (ok, message) => { if (!ok) throw new Error(message); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// Verify the exact embedded body bytes of a Python-produced canonical envelope.
// No JavaScript float reserialization is involved. This checks integrity, not
// provenance, admission or a training receipt. The caller pins the outer bytes.
export function parsePythonCandidateEnvelope(bytes, expectedRawSha256) {
  check(bytes instanceof Uint8Array && typeof expectedRawSha256 === 'string'
    && /^[0-9a-f]{64}$/.test(expectedRawSha256) && sha(bytes) === expectedRawSha256,
  'Candidate raw-byte hash mismatch');
  const raw = Buffer.from(bytes), text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  check(Buffer.from(text).equals(raw) && text.startsWith('{"body":{'), 'Expected exact Python envelope bytes');
  const envelope = JSON.parse(text);
  check(envelope && Object.keys(envelope).length === 2 && Object.hasOwn(envelope,'body')
    && typeof envelope.sha256 === 'string' && /^[0-9a-f]{64}$/.test(envelope.sha256), 'Invalid candidate envelope');
  const begin = 8;
  let depth = 0, quoted = false, escaped = false, end = null;
  for (let i = begin; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  check(end !== null && text.slice(end) === `,"sha256":"${envelope.sha256}"}`,
    'Unexpected candidate envelope spelling');
  const bodyText = text.slice(begin,end);
  check(sha(Buffer.from(bodyText)) === envelope.sha256, 'Candidate embedded-body hash mismatch');
  return { body: JSON.parse(bodyText), raw_sha256: expectedRawSha256,
    embedded_body_sha256: envelope.sha256,
    limitation: 'Exact embedded-byte integrity only; not authentication or independent canonical-format proof' };
}
