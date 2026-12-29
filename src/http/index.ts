#!/usr/bin/env node
import express from 'express';
import type { Request, Response } from 'express';
import { createHash, randomUUID } from 'crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from '../server';
import { packageInfo } from '../util/version';
import { whoami, WhoamiCache } from '../util/whoami';
import { KnownKeys, MAX_COMMANDS, Slots, Window, WrongKeys } from './limits';
import { createRejectionReporter, readInternalSecret, type RejectReason } from './rejections';

const PORT = parseInt(process.env.PORT || '3210', 10);
const HOST = process.env.HOST || '127.0.0.1';
// See note in src/util/env.ts — default MUST include the /api globalPrefix.
const PUBLIC_API = 'https://api.otwa.cloud/api';
const API_BASE = (process.env.OTWA_API_BASE?.trim() || PUBLIC_API).replace(/\/+$/, '');

// Public hostname this server is exposed under. Used to build absolute URLs in
// the RFC 9728 protected-resource metadata and the WWW-Authenticate challenge.
// Override for staging.
const PUBLIC_BASE = (process.env.MCP_PUBLIC_BASE?.trim() || 'https://mcp.otwa.cloud').replace(/\/+$/, '');

// The OAuth 2.0 Authorization Server clients should talk to. This is currently
// the same otwa-cloud-api host that issues API keys; once the AS endpoints
// (RFC 8628 device-code + RFC 7591 DCR + RFC 8414 metadata) ship, clients that
// support OAuth will discover them automatically via the metadata below.
const OAUTH_AS = (process.env.OTWA_OAUTH_AS?.trim() || 'https://api.otwa.cloud').replace(/\/+$/, '');

// Refused requests are reported to the API (on another box, reached at OTWA_API_BASE — the same base the tools use)
// at /internal/mcp/rejected, authenticated by MCP_INTERNAL_SECRET. Without a secret, nothing is reported.
const INTERNAL_SECRET = readInternalSecret(process.env.MCP_INTERNAL_SECRET_FILE);
const rejections = createRejectionReporter({ url: `${API_BASE}/internal/mcp/rejected`, secret: INTERNAL_SECRET });
const whoamiCache = new WhoamiCache();

const wrongKeys = new WrongKeys();
const perKey = new Window(240, 60_000);
const running = new Slots(10);
// One account can have any number of keys.
const perAccount = new Window(600, 60_000);
const runningOfAccount = new Slots(20);
const known = new KnownKeys();

/** Tells the API who is asking, so that its own limit counts callers and not this server. */
const callerHeaders = (caller: string, ip: string): Record<string, string> =>
  INTERNAL_SECRET && API_BASE !== PUBLIC_API
    ? { 'x-mcp-internal': INTERNAL_SECRET, 'x-mcp-caller': caller, ...(ip ? { 'x-forwarded-for': ip } : {}) }
    : {};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(express.json({ limit: '1mb' }));

const pkg = packageInfo();

app.get('/healthz', (_req: Request, res: Response) => {
  res.json({ ok: true, service: pkg.name, version: pkg.version });
});

// RFC 9728 OAuth 2.0 Protected Resource Metadata.
// Announces that this MCP server is an OAuth-protected resource served by the
// otwa.cloud authorization server. Clients that support OAuth discover the AS
// here, then fetch its metadata from `${OAUTH_AS}/.well-known/oauth-authorization-server`
// to learn the device-code + token endpoints.
//
// Until the AS endpoints ship, callers using Bearer API keys continue to work
// unchanged — this metadata document is purely additive.
const protectedResourceMetadata = () => ({
  resource: `${PUBLIC_BASE}/mcp`,
  authorization_servers: [OAUTH_AS],
  bearer_methods_supported: ['header'],
  scopes_supported: [
    'account:read',
    'servers:read', 'servers:write', 'servers:destroy',
    'billing:read',
    'webhooks:read', 'webhooks:write',
    'domains:read', 'domains:write',
    'bgp:read', 'bgp:write',
    'tickets:read', 'tickets:write',
  ],
  resource_name: '@otwa/mcp-server',
  resource_documentation: 'https://otwa.cloud/docs/integrations/mcp',
});
app.get('/.well-known/oauth-protected-resource', (_req: Request, res: Response) => {
  res.set('Cache-Control', 'public, max-age=3600').json(protectedResourceMetadata());
});
// Also serve the path-suffixed form some clients try first.
app.get('/.well-known/oauth-protected-resource/mcp', (_req: Request, res: Response) => {
  res.set('Cache-Control', 'public, max-age=3600').json(protectedResourceMetadata());
});

const WWW_AUTH_HEADER =
  `Bearer realm="otwa-mcp", resource_metadata="${PUBLIC_BASE}/.well-known/oauth-protected-resource"`;

app.get('/', (_req: Request, res: Response) => {
  res.json({
    name: pkg.name,
    version: pkg.version,
    transport: 'streamable-http',
    docs: 'https://otwa.cloud/docs/integrations/mcp',
    endpoints: {
      mcp: 'POST /mcp',
      health: 'GET /healthz',
    },
    auth: 'Bearer otwa_… (from https://otwa.cloud/dashboard/api)',
  });
});

function extractBearer(req: Request): string | null {
  const raw = req.header('authorization') || req.header('Authorization');
  if (!raw) return null;
  const m = /^Bearer\s+(.+)$/.exec(raw.trim());
  return m && m[1] ? m[1].trim() : null;
}

/** Stateless Streamable HTTP — every request gets a fresh McpServer + transport,
 *  scoped to the caller's API key. No session state lives on the server, so we
 *  scale horizontally without sticky sessions and a leaked session id is useless. */
app.post('/mcp', async (req: Request, res: Response) => {
  // mcp.otwa.cloud is served straight from this box; nginx sets X-Real-IP to the connecting client.
  const ip = req.header('x-real-ip') || req.socket.remoteAddress || '';
  const ua = req.header('user-agent') || undefined;
  const refuse = (reason: RejectReason, message: string, error?: 'invalid_token'): void => {
    rejections.record(reason, ip, ua);
    // error="invalid_token" (RFC 6750) is what tells an AI app to refresh or redo its sign-in.
    const challenge = error ? `${WWW_AUTH_HEADER}, error="${error}", error_description="${message.replace(/["\\]/g, '')}"` : WWW_AUTH_HEADER;
    res.set('WWW-Authenticate', challenge).status(401).json({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });
  };

  const busy = (message: string, seconds: number): void => {
    res.set('Retry-After', String(seconds)).status(429).json({ jsonrpc: '2.0', error: { code: -32029, message }, id: null });
  };

  if (Array.isArray(req.body) && req.body.length > MAX_COMMANDS) {
    res.status(400).json({ jsonrpc: '2.0', error: { code: -32600, message: `At most ${MAX_COMMANDS} commands in one request.` }, id: null });
    return;
  }

  const apiKey = extractBearer(req);
  if (!apiKey) {
    refuse(
      'no_token',
      'Missing Authorization header. Sign in through your AI app, or set "Authorization: Bearer otwa_…" with an ' +
        'API key from https://otwa.cloud/dashboard/api',
    );
    return;
  }
  if (!apiKey.startsWith('otwa_')) {
    refuse('bad_prefix', 'Bearer token does not look like an otwa.cloud credential (expected prefix "otwa_").', 'invalid_token');
    return;
  }

  // Is the credential still good, and what may it do? Answered by the API (cached briefly). A refused credential
  // gets a 401 here — before, an expired sign-in was accepted and every tool then failed, and an AI app only
  // refreshes its sign-in on a 401.
  const cacheKey = createHash('sha256').update(apiKey).digest('hex');
  let who = whoamiCache.get(cacheKey);
  if (!who) {
    const good = known.has(cacheKey);
    if (!good && !wrongKeys.mayAsk(ip)) {
      busy('Too many wrong keys from your network. Try again in a minute.', 60);
      return;
    }
    who = await whoami(API_BASE, apiKey, `${pkg.name}/${pkg.version} (hosted)`, callerHeaders(`key:${cacheKey}`, ip));
    whoamiCache.set(cacheKey, who);
    if (who.status === 'ok') known.add(cacheKey);
    if (who.status === 'unavailable' && !good) {
      res.set('Retry-After', '10').status(503).json({ jsonrpc: '2.0', error: { code: -32603, message: 'The otwa.cloud API could not be asked about this key. Try again shortly.' }, id: null });
      return;
    }
  }
  if (who.status === 'invalid') {
    known.drop(cacheKey);
    wrongKeys.count(ip, cacheKey);
    refuse('invalid_token', who.message, 'invalid_token');
    return;
  }
  const scopes = who.status === 'ok' ? who.scopes : null;
  const account = who.status === 'ok' && who.account ? who.account : cacheKey;
  // Counted by command: ten in one request are ten.
  const commands = Array.isArray(req.body) ? req.body.length : 1;
  if (!perKey.hit(cacheKey, undefined, commands)) {
    busy(`This key sent more than ${perKey.max} commands in a minute. Try again shortly.`, 30);
    return;
  }
  if (!perAccount.hit(account, undefined, commands)) {
    busy(`Your account sent more than ${perAccount.max} commands in a minute. Try again shortly.`, 30);
    return;
  }
  if (!running.take(cacheKey)) {
    busy('This key already has 10 requests running. Wait for one to finish.', 2);
    return;
  }
  if (!runningOfAccount.take(account)) {
    running.give(cacheKey);
    busy('Your account already has 20 requests running. Wait for one to finish.', 2);
    return;
  }
  res.once('close', () => { running.give(cacheKey); runningOfAccount.give(account); });

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  // Capture User-Agent (truncated) as the telemetry client label so the SA
  // dashboard can show "X% Claude Code, Y% Cursor, …" without a separate
  // header. Header is optional + untrusted — only kept as a labelling hint.
  const clientLabel = (ua || '').slice(0, 200) || null;
  const server = createServer(
    { apiKey, apiBase: API_BASE, telemetry: true, headers: callerHeaders(`key:${cacheKey}`, ip) },
    { transport: 'http', clientLabel, scopes },
  );

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[otwa-mcp-http] handler error: ${msg}\n`);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal error. Try again shortly.' },
        id: null,
      });
    }
  }
});

// GET /mcp and DELETE /mcp are part of the Streamable HTTP spec for stateful
// servers (session resumption + termination). We're stateless — refuse them
// with the spec-compliant error so clients know not to bother.
app.get('/mcp', (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method Not Allowed. This server is stateless — use POST /mcp.' },
    id: null,
  });
});
app.delete('/mcp', (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method Not Allowed. This server is stateless.' },
    id: null,
  });
});

app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'not_found', path: req.path });
});

const reqId = (): string => randomUUID();
app.use((err: Error, req: Request, res: Response, _next: express.NextFunction) => {
  const id = reqId();
  process.stderr.write(`[otwa-mcp-http] ${id} ${req.method} ${req.path}: ${err.stack || err.message}\n`);
  if (!res.headersSent) {
    res.status(500).json({ error: 'internal_error', requestId: id });
  }
});

const httpServer = app.listen(PORT, HOST, () => {
  process.stdout.write(
    `[otwa-mcp-http] ${pkg.name} ${pkg.version} listening on ${HOST}:${PORT} (API base: ${API_BASE})\n`,
  );
});

const shutdown = (signal: string): void => {
  process.stderr.write(`[otwa-mcp-http] shutdown on ${signal}\n`);
  rejections.stop();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
