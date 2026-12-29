/** Ask the API whether a credential is good and which scopes it carries (GET /v1/integrations/mcp/whoami). */
export type WhoamiResult =
  | { status: 'ok'; scopes: string[]; kind: string; account?: string }
  /** The API refused the credential (expired, revoked, unknown): the caller must sign in again. */
  | { status: 'invalid'; message: string }
  /** The API could not be asked (network, 5xx, an API without the route): carry on, the API still checks each call. */
  | { status: 'unavailable' };

export async function whoami(apiBase: string, token: string, userAgent: string, headers: Record<string, string> = {}, timeoutMs = 5_000): Promise<WhoamiResult> {
  let res: Response;
  try {
    res = await fetch(`${apiBase.replace(/\/+$/, '')}/v1/integrations/mcp/whoami`, {
      headers: { ...headers, authorization: `Bearer ${token}`, accept: 'application/json', 'user-agent': userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { status: 'unavailable' };
  }
  if (res.status === 401 || res.status === 403) {
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const message = typeof body?.message === 'string' ? body.message : 'The credential was refused.';
    return { status: 'invalid', message };
  }
  if (!res.ok) return { status: 'unavailable' };
  const body = (await res.json().catch(() => null)) as { scopes?: unknown; kind?: unknown; account?: unknown } | null;
  if (!body || !Array.isArray(body.scopes)) return { status: 'unavailable' };
  return { status: 'ok', scopes: body.scopes.filter((s): s is string => typeof s === 'string'), kind: String(body.kind ?? ''), ...(typeof body.account === 'string' ? { account: body.account } : {}) };
}

/** A short-lived memory of answers, so an AI app's burst of requests costs one lookup. Keyed by a hash of the token,
 *  never the token. A refused credential is remembered too (briefly), so a stuck client does not hammer the API. */
export class WhoamiCache {
  private readonly map = new Map<string, { at: number; value: WhoamiResult }>();
  constructor(private readonly okMs = 30_000, private readonly invalidMs = 10_000, private readonly max = 5_000) {}

  get(key: string): WhoamiResult | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    const ttl = hit.value.status === 'ok' ? this.okMs : this.invalidMs;
    if (Date.now() - hit.at > ttl) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: WhoamiResult): void {
    if (value.status === 'unavailable') return;
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value as string);
    this.map.set(key, { at: Date.now(), value });
  }
}
