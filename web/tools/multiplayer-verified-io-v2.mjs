// Bound concurrent filesystem checks while retaining the caller's exact order.
// Every started operation settles before rejection; no background validation is
// left running after a failed integrity check.
import assert from 'node:assert/strict';
export async function boundedMap(values, operation, concurrency = 16) {
  assert(Number.isInteger(concurrency) && concurrency > 0 && concurrency <= 16);
  const entries = Array.from(values), results = new Array(entries.length);
  let next = 0, failure = null;
  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, async () => {
    while (next < entries.length && !failure) {
      const index = next++;
      try { results[index] = await operation(entries[index], index); }
      catch (error) { failure ??= error; }
    }
  }));
  if (failure) throw failure;
  return results;
}
