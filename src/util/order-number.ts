import { createHash, randomUUID } from 'crypto';

/** An assistant repeats a call when it got no answer in time. With a new number each time the API took that for a second
 *  order. So the same order (same key, address and values) keeps its number for ten minutes, and the API answers with the
 *  result of the first one. The numbers stay random; only a hash of the order is kept here. */
const KEEP_MS = 10 * 60 * 1000;
const MAX = 5000;
const known = new Map<string, { number: string; until: number }>();

export function orderNumber(apiKey: string, path: string, body: unknown, now = Date.now()): string {
  const id = createHash('sha256').update(JSON.stringify([apiKey, path, body ?? null])).digest('hex');
  const had = known.get(id);
  if (had && had.until > now) return had.number;
  for (const [k, v] of known) if (v.until <= now || known.size >= MAX) known.delete(k); else break;
  const number = `mcp-${randomUUID()}`;
  known.delete(id);
  known.set(id, { number, until: now + KEEP_MS });
  return number;
}
