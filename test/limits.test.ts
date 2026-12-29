// What one caller may ask of the hosted endpoint (src/http/limits.ts) and the check of ids (src/client/http.ts).
import { afterEach, expect, it, vi } from 'vitest';
import { assertPlainPath, OtwaClient } from '../src/client/http';
import { KnownKeys, Slots, Window, WrongKeys } from '../src/http/limits';

const id = '11111111-1111-4111-8111-111111111111';
afterEach(() => { vi.unstubAllGlobals(); });

it('refuses an id that would change the address, before anything is sent', async () => {
  for (const bad of ['..', '.', '', ' ', '../x', 'a/b', 'a\\b', 'a\nb']) {
    expect(() => assertPlainPath(`/v1/servers/${id}/addons/${encodeURIComponent(bad)}`), JSON.stringify(bad)).toThrow(/not a valid id/);
  }
  expect(() => assertPlainPath('/v1/domains/%2e%2e/renew')).toThrow(/not a valid id/);
  assertPlainPath(`/v1/servers/${id}/ips/203.0.113.4/ptr?path=${encodeURIComponent('/a/../b')}`);
  const sent = vi.fn();
  vi.stubGlobal('fetch', sent);
  await expect(new OtwaClient({ apiKey: 'otwa_x', apiBase: 'https://api.test' }).request(`/v1/servers/${id}/addons/..`, { method: 'DELETE' })).rejects.toThrow(/not a valid id/);
  expect(sent).not.toHaveBeenCalled();
});

it('does not name the address of the API when it cannot be reached', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('fetch failed')));
  await expect(new OtwaClient({ apiKey: 'otwa_x', apiBase: 'http://inner.test:3000' }).request('/v1/me')).rejects.toThrow(/^(?!.*inner\.test)/);
});

it('counts in windows, gives places back and forgets a known key after its time', () => {
  const w = new Window(2, 1000);
  expect([w.hit('a', 0), w.hit('a', 1), w.full('a', 2), w.hit('a', 3), w.full('b', 3), w.hit('a', 1001)]).toEqual([true, true, true, false, false, true]);
  expect([w.hit('c', 0, 2), w.hit('c', 0, 1)]).toEqual([true, false]);
  const s = new Slots(1);
  expect([s.take('k'), s.take('k'), s.give('k'), s.take('k')]).toEqual([true, false, undefined, true]);
  const k = new KnownKeys(10, 2);
  k.add('1', 0); k.add('2', 0); k.add('3', 0);
  expect([k.has('1', 1), k.has('3', 1), k.has('3', 11)]).toEqual([false, true, false]);
});

it('counts one wrong key once however often it comes, and leaves a gap for others behind a full address', () => {
  const w = new WrongKeys(3, 1);
  for (let i = 0; i < 100; i++) w.count('v', 'same', 0);
  expect(w.mayAsk('v', 0)).toBe(true);
  w.count('v', 'b', 0);
  w.count('v', 'c', 0);
  expect([w.mayAsk('v', 1), w.mayAsk('v', 2), w.mayAsk('other', 2), w.mayAsk('v', 1500)]).toEqual([true, false, true, true]);
});
