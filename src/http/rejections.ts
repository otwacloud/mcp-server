import { createHash } from 'crypto';
import { readFileSync } from 'fs';

/** Requests the hosted endpoint refuses before any tool runs are reported to the API in batches, so SuperAdmin can
 *  see AI apps failing to connect (12-18: on 444host and sunucu, thousands of refused requests in seven weeks, all invisible). The client IP is
 *  never sent — a salted hash, to count distinct callers. Our own estate is left out: SuperAdmin, probes and our
 *  tests are not customers trying to connect. */
export type RejectReason = 'no_token' | 'bad_prefix' | 'invalid_token';

const LOOPBACK = ['127.', '::1', '::ffff:127.'];

/** Address prefixes that are ours (comma-separated, e.g. "10.1.,10.2.3."), from MCP_OWN_NETWORKS — set in the
 *  hosted server's deploy config, never in this public package. Loopback is always ours. */
export function ownNetworks(env: string | undefined = process.env.MCP_OWN_NETWORKS): string[] {
  const extra = (env || '').split(',').map((p) => p.trim()).filter(Boolean);
  return [...LOOPBACK, ...extra];
}

export function isOwnNetwork(ip: string, prefixes: readonly string[] = ownNetworks()): boolean {
  return prefixes.some((p) => ip === p || ip.startsWith(p));
}

/** The shared secret the API checks on /api/internal/mcp/rejected. The API runs on another box, so
 *  the secret is set here on its own: MCP_INTERNAL_SECRET, or a file named by MCP_INTERNAL_SECRET_FILE holding the
 *  bare value or a `MCP_INTERNAL_SECRET=` line. Empty = reporting off. */
export function readInternalSecret(file: string | undefined): string {
  if (process.env.MCP_INTERNAL_SECRET) return process.env.MCP_INTERNAL_SECRET.trim();
  if (!file) return '';
  try {
    const raw = readFileSync(file, 'utf8');
    const m = /^MCP_INTERNAL_SECRET=(.*)$/m.exec(raw);
    return (m ? m[1] : raw).trim().replace(/^['"]|['"]$/g, '');
  } catch {
    return '';
  }
}

export interface RejectionReporter {
  record(reason: RejectReason, ip: string, userAgent: string | undefined): void;
  stop(): void;
}

export function createRejectionReporter(opts: { url: string; secret: string; flushMs?: number }): RejectionReporter {
  if (!opts.secret) return { record: () => undefined, stop: () => undefined };
  let buf: Array<{ reason: RejectReason; clientLabel: string | null; ipHash: string; at: string }> = [];
  const flush = async (): Promise<void> => {
    if (!buf.length) return;
    const events = buf.splice(0, 500);
    try {
      await fetch(opts.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mcp-internal': opts.secret },
        body: JSON.stringify({ events }),
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      /* statistics only — a lost batch is acceptable, a blocked request is not */
    }
  };
  const timer = setInterval(() => void flush(), opts.flushMs ?? 30_000);
  timer.unref();
  return {
    record(reason, ip, userAgent) {
      if (!ip || isOwnNetwork(ip)) return;
      if (buf.length >= 5_000) return; // the API is unreachable; drop rather than grow without end
      buf.push({
        reason,
        clientLabel: (userAgent || '').slice(0, 200) || null,
        ipHash: createHash('sha256').update(`${opts.secret}:${ip}`).digest('hex').slice(0, 32),
        at: new Date().toISOString(),
      });
      if (buf.length >= 200) void flush();
    },
    stop() {
      clearInterval(timer);
      void flush();
    },
  };
}
