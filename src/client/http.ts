import { randomUUID } from 'crypto';
import { orderNumber } from '../util/order-number';
import { mapHttpError, OtwaApiError } from './errors';
import { packageInfo } from '../util/version';

export interface OtwaClientOptions {
  apiKey: string;
  apiBase: string;
  /** Request timeout in milliseconds. Default 30s — provisioning isn't fast. */
  timeoutMs?: number;
  /** Sent with every request (the hosted endpoint names its caller this way). */
  headers?: Record<string, string>;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** Sends an Idempotency-Key. `true`: an order, which keeps its number when the assistant repeats it (util/order-number.ts).
   *  'each': every call counts, such as wiping a disk a second time. */
  idempotent?: boolean | 'each';
  /** Override default timeout for slow endpoints (provisioning, invoice PDF). */
  timeoutMs?: number;
  /** When true, returns the raw Response so callers can stream / read binary. */
  raw?: boolean;
}

export class OtwaClient {
  private readonly userAgent: string;

  constructor(private readonly opts: OtwaClientOptions) {
    const pkg = packageInfo();
    this.userAgent = `${pkg.name}/${pkg.version} (+https://otwa.cloud/docs/integrations/mcp)`;
  }

  async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const headers: Record<string, string> = {
      ...this.opts.headers,
      'Authorization': `Bearer ${this.opts.apiKey}`,
      'Accept': 'application/json',
      'User-Agent': this.userAgent,
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.idempotent) {
      headers['Idempotency-Key'] = options.idempotent === 'each' ? `mcp-${randomUUID()}` : orderNumber(this.opts.apiKey, path, options.body);
    }

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? this.opts.timeoutMs ?? 30_000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(url, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (err: unknown) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('aborted')) {
        throw new OtwaApiError(
          `Request to ${path} timed out after ${timeoutMs}ms. Retry, or check otwa.cloud status at https://otwa.cloud/status`,
          0,
          'timeout',
        );
      }
      throw new OtwaApiError(
        `Network error contacting the otwa.cloud API: ${msg}`,
        0,
        'network_error',
      );
    }
    clearTimeout(timer);

    if (options.raw) {
      if (!res.ok) {
        const body = await safeReadJson(res);
        throw mapHttpError(res.status, body, res.headers.get('x-request-id') || undefined, res.headers.get('retry-after'));
      }
      return res as unknown as T;
    }

    // 204 No Content: many DELETE endpoints return empty
    if (res.status === 204) {
      return { ok: true } as T;
    }

    const body = await safeReadJson(res);
    if (!res.ok) {
      throw mapHttpError(res.status, body, res.headers.get('x-request-id') || undefined, res.headers.get('retry-after'));
    }
    return body as T;
  }

  private buildUrl(path: string, query?: RequestOptions['query']): string {
    const base = this.opts.apiBase;
    const normalised = path.startsWith('/') ? path : `/${path}`;
    assertPlainPath(normalised);
    const url = new URL(`${base}${normalised}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v === undefined || v === null || v === '') continue;
        url.searchParams.set(k, String(v));
      }
    }
    return url.toString();
  }
}

/** An id of `..` survives encodeURIComponent, and the URL parser then removes the part before it: "remove add-on `..`"
 *  became "delete the server". An empty id does the same with one part less. Neither is ever a real id. */
export function assertPlainPath(path: string): void {
  const parts = path.split('?')[0]!.split('/').slice(1);
  for (const part of parts) {
    let plain: string;
    try {
      plain = decodeURIComponent(part);
    } catch {
      plain = '';
    }
    if (/^\s*\.{0,2}\s*$/.test(plain) || /[\\/\u0000-\u001f]/.test(plain)) {
      throw new OtwaApiError('That is not a valid id. Read the id from the matching list tool first.', 0, 'invalid_id');
    }
  }
}

async function safeReadJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}
