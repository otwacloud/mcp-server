import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { MONEY_TOOLS, TOOL_ANNOTATIONS, UNTRUSTED_TOOLS } from './_annotations';
import { asUntrusted } from './_helpers';
import { TOOL_SCOPES } from './_scopes';

export interface ToolCall {
  toolName: string;
  /** undefined when the handler threw past its own error handling. */
  result: CallToolResult | undefined;
  durationMs: number;
}

export interface WrapOptions {
  /** Ask the person directly before a destructive or paid call, when their client supports it (MCP elicitation).
   *  Only for a connection that stays open (stdio): the hosted endpoint answers each request on its own and
   *  cannot wait for a reply, so there the `confirm: true` argument stays the only guard. */
  askPerson?: boolean;
  /** Called after every tool call (usage statistics). Must never throw. */
  onCall?: (call: ToolCall) => void;
  /** The scopes the caller's key or sign-in carries. A tool needing a scope outside them is registered disabled, so
   *  the app is not shown tools that can only answer "missing scope". null/undefined = show all (the scopes could
   *  not be read; the API still enforces them on every call). */
  allowedScopes?: readonly string[] | null;
}

/** True when a caller holding `granted` can use the tool (every scope its routes need, or the wildcard). */
export function toolAllowed(name: string, granted: readonly string[] | null | undefined): boolean {
  if (!granted) return true;
  if (granted.includes('*')) return true;
  return (TOOL_SCOPES[name] ?? []).every((s) => granted.includes(s));
}

/** Arguments that are never repeated back in a question: the confirm flags themselves, and anything that may
 *  hold a secret or a whole file. */
const FLAG_ARGS = new Set(['confirm', 'iAcknowledgeDataLoss']);
const HIDDEN_ARG = /pass|secret|token|content|key/i;

export const DECLINED_TEXT = 'Declined by the person — nothing was changed.';

/** True when the person must be asked first: the tool replaces, removes or interrupts something, or spends money. */
export function needsPerson(name: string): boolean {
  return TOOL_ANNOTATIONS[name]?.destructiveHint === true || MONEY_TOOLS.has(name);
}

/** The question put to the person, built from the call's own arguments. */
export function questionFor(name: string, title: string | undefined, args: unknown): string {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const shown = Object.entries(a)
    .filter(([k, v]) => !FLAG_ARGS.has(k) && !HIDDEN_ARG.test(k) && ['string', 'number', 'boolean'].includes(typeof v))
    .slice(0, 6)
    .map(([k, v]) => `${k}: ${String(v).slice(0, 80)}`)
    .join(', ');
  const tail = MONEY_TOOLS.has(name)
    ? ' This can charge your account balance.'
    : 'iAcknowledgeDataLoss' in a
      ? ' This permanently destroys data and cannot be undone.'
      : '';
  return `${title || name}${shown ? ` (${shown})` : ''}?${tail}`;
}

/**
 * A view of the server whose registerTool adds, for every tool:
 *  - its annotations (read-only / destructive / idempotent / open-world) from the one table,
 *  - a direct question to the person before a destructive or paid call, where the client can show one,
 *  - the untrusted-text notice on results that carry text written by others.
 * A tool with no entry in the table fails at start-up: a missing safety hint must not ship quietly.
 */
export function wrapServer(serverIn: McpServer, opts: WrapOptions = {}): McpServer {
  const server = Object.create(serverIn) as McpServer;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  server.registerTool = ((name: string, cfg: any, cb: any) => {
    const annotations = TOOL_ANNOTATIONS[name];
    if (!annotations) throw new Error(`Tool ${name} has no entry in src/tools/_annotations.ts`);
    const ask = opts.askPerson === true && needsPerson(name);
    const untrusted = UNTRUSTED_TOOLS.has(name);

    // The SDK calls a tool as (args, extra), or as (extra) alone when it declares no inputSchema.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const run = async (...a: any[]): Promise<CallToolResult> => {
      const args = a.length > 1 ? a[0] : undefined;
      if (ask && serverIn.server.getClientCapabilities()?.elicitation) {
        const message = questionFor(name, cfg?.title, args);
        const answer = await serverIn.server
          .elicitInput({
            message,
            requestedSchema: {
              type: 'object',
              properties: { confirm: { type: 'boolean', title: 'Confirm', description: message } },
              required: ['confirm'],
            },
          })
          .catch(() => null);
        const accepted = answer?.action === 'accept' && (answer.content as { confirm?: unknown } | undefined)?.confirm === true;
        if (!accepted) return { isError: true, content: [{ type: 'text', text: DECLINED_TEXT }] };
      }
      const result = (await cb(...a)) as CallToolResult;
      return untrusted ? asUntrusted(result) : result;
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = async (...a: any[]): Promise<CallToolResult> => {
      if (!opts.onCall) return run(...a);
      const startMs = Date.now();
      let result: CallToolResult | undefined;
      try {
        result = await run(...a);
        return result;
      } finally {
        try {
          opts.onCall({ toolName: name, result, durationMs: Date.now() - startMs });
        } catch {
          /* statistics never break a tool call */
        }
      }
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const registered = serverIn.registerTool(name, { ...cfg, annotations: { title: cfg?.title, ...annotations, ...cfg?.annotations } }, handler as any);
    if (!toolAllowed(name, opts.allowedScopes)) registered.disable();
    return registered;
  }) as McpServer['registerTool'];
  return server;
}
