// Listing only the tools a key can use, and the hosted endpoint's credential check. The API is never reached:
// fetch is replaced.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server';
import { TOOL_ANNOTATIONS } from '../src/tools/_annotations';
import { TOOL_SCOPES } from '../src/tools/_scopes';
import { toolAllowed } from '../src/tools/_wrap';
import { whoami, WhoamiCache } from '../src/util/whoami';
import { isOwnNetwork } from '../src/http/rejections';

let requests: Array<{ url: string; method: string }> = [];
let respond: ((url: string) => Response) | null = null;
const realFetch = globalThis.fetch;
beforeEach(() => {
  requests = [];
  respond = null;
  globalThis.fetch = (async (url: any, init?: any) => {
    requests.push({ url: String(url), method: init?.method || 'GET' });
    if (respond) return respond(String(url));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
});
afterAll(() => { globalThis.fetch = realFetch; });

async function connect(scopes: readonly string[] | null) {
  const server = createServer({ apiKey: 'otwa_test', apiBase: 'https://api.invalid', telemetry: false }, { transport: 'stdio', scopes });
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe('tools by scope', () => {
  it('every tool has a scope entry, generated from the API', () => {
    expect(Object.keys(TOOL_SCOPES).sort()).toEqual(Object.keys(TOOL_ANNOTATIONS).sort());
    expect([...TOOL_SCOPES.otwa_list_servers]).toEqual(['servers:read']);
  });

  it('a read-only key is shown only the tools it can use', async () => {
    const granted = ['account:read', 'servers:read', 'billing:read'];
    const client = await connect(granted);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('otwa_list_servers');
    expect(names).not.toContain('otwa_destroy_server');
    expect(names).not.toContain('otwa_list_domains');
    for (const n of names) expect(toolAllowed(n, granted), n).toBe(true);
  });

  it('a hidden tool cannot be called either', async () => {
    const client = await connect(['account:read']);
    const r: any = await client
      .callTool({ name: 'otwa_destroy_server', arguments: { id: 's1', confirm: true } })
      .catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }));
    expect(r.isError).toBe(true);
    expect(requests.length).toBe(0);
  });

  it('the wildcard scope, or unknown scopes, show every tool', async () => {
    const all = Object.keys(TOOL_ANNOTATIONS).length;
    expect((await (await connect(['*'])).listTools()).tools.length).toBe(all);
    expect((await (await connect(null)).listTools()).tools.length).toBe(all);
  });
});

describe('credential check', () => {
  it('whoami: good, refused and unreachable credentials', async () => {
    respond = () => new Response(JSON.stringify({ kind: 'oauth', scopes: ['servers:read'] }), { status: 200 });
    expect(await whoami('https://api.invalid', 'otwa_at_x', 'ua')).toEqual({ status: 'ok', scopes: ['servers:read'], kind: 'oauth' });
    expect(requests[0].url).toBe('https://api.invalid/v1/integrations/mcp/whoami');
    respond = () => new Response(JSON.stringify({ message: 'OAuth access token is invalid, expired, or revoked.' }), { status: 401 });
    expect(await whoami('https://api.invalid', 'otwa_at_x', 'ua')).toEqual({ status: 'invalid', message: 'OAuth access token is invalid, expired, or revoked.' });
    respond = () => new Response('bad gateway', { status: 502 });
    expect(await whoami('https://api.invalid', 'otwa_at_x', 'ua')).toEqual({ status: 'unavailable' });
    respond = () => { throw new Error('ECONNREFUSED'); };
    expect(await whoami('https://api.invalid', 'otwa_at_x', 'ua')).toEqual({ status: 'unavailable' });
  });

  it('the cache keeps answers briefly and never an outage', () => {
    const c = new WhoamiCache(50, 50);
    c.set('a', { status: 'ok', scopes: [], kind: 'api_key' });
    c.set('b', { status: 'unavailable' });
    expect(c.get('a')?.status).toBe('ok');
    expect(c.get('b')).toBeUndefined();
  });

  it('our own networks are not counted as refused customers', () => {
    const mine = ['10.20.', '192.0.2.'];
    expect(isOwnNetwork('10.20.0.11', [...mine, '127.'])).toBe(true);
    expect(isOwnNetwork('192.0.2.150', mine)).toBe(true);
    expect(isOwnNetwork('127.0.0.1'), 'loopback is always ours').toBe(true);
    expect(isOwnNetwork('198.51.100.4', mine)).toBe(false);
    expect(isOwnNetwork('10.2.0.1', mine)).toBe(false);
  });
});
