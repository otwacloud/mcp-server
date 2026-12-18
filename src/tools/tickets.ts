import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OtwaClient } from '../client/http';
import { jsonResult, safeHandler } from './_helpers';

const idArg = { id: z.string().describe('Ticket UUID. Source: otwa_list_tickets.') };

/** Support tickets (scopes `tickets:read` / `tickets:write`, both opt-in). Text only: files are attached and
 *  downloaded in the dashboard. */
export function registerTicketTools(server: McpServer, client: OtwaClient): void {
  server.registerTool(
    'otwa_list_tickets',
    {
      title: 'List support tickets',
      description:
        'Every support ticket on the account, most recently active first: number, subject, status, priority, ' +
        'department and how many replies it has. Status `replied` or `pending` means support is waiting for the ' +
        'user; `new`, `open` and `customer_replied` mean support has it. Requires `tickets:read`.',
      inputSchema: {},
    },
    safeHandler(async () => jsonResult(await client.request('/v1/tickets'))),
  );

  server.registerTool(
    'otwa_get_ticket',
    {
      title: 'Get a support ticket',
      description:
        'One ticket with its opening message and the conversation in order. Each reply says whether it came from ' +
        '`support` or the `customer`. Requires `tickets:read`.',
      inputSchema: idArg,
    },
    safeHandler(async ({ id }) => jsonResult(await client.request(`/v1/tickets/${encodeURIComponent(id)}`))),
  );

  server.registerTool(
    'otwa_open_ticket',
    {
      title: 'Open a support ticket',
      description:
        'Opens a new ticket with the support team and returns it. Ask the user before sending: show them the ' +
        'subject and message you are about to send. Say what is wrong, since when, and which server — pass ' +
        '`relatedServerId` when it is about one server. An account may have 2 tickets in progress; when that limit ' +
        'is reached, reply on an existing ticket instead (otwa_reply_ticket). A retried call does not open a ' +
        'second ticket. Requires `tickets:write`.',
      inputSchema: {
        subject: z.string().min(3).max(255).describe('One line that names the problem.'),
        message: z.string().min(10).max(10_000).describe('The full description: what happens, since when, what was already tried.'),
        department: z.enum(['billing', 'technical', 'sales', 'abuse', 'other']).optional().describe('Default other.'),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().describe('Default medium.'),
        relatedServerId: z.string().optional().describe('UUID of one of the account\'s servers this is about. Source: otwa_list_servers.'),
      },
    },
    safeHandler(async (body) => jsonResult(await client.request('/v1/tickets', { method: 'POST', idempotent: true, body }))),
  );

  server.registerTool(
    'otwa_reply_ticket',
    {
      title: 'Reply to a support ticket',
      description:
        'Adds the user\'s reply to an existing ticket and returns the updated conversation. Ask the user before ' +
        'sending. A reply on a resolved or closed ticket reopens it. Requires `tickets:write`.',
      inputSchema: { ...idArg, message: z.string().min(1).max(10_000).describe('The reply text.') },
    },
    safeHandler(async ({ id, message }) =>
      jsonResult(await client.request(`/v1/tickets/${encodeURIComponent(id)}/reply`, { method: 'POST', body: { message } }))),
  );

  server.registerTool(
    'otwa_close_ticket',
    {
      title: 'Close a support ticket',
      description: 'Marks a ticket closed. Closing one that is already closed changes nothing. Requires `tickets:write`.',
      inputSchema: idArg,
    },
    safeHandler(async ({ id }) => jsonResult(await client.request(`/v1/tickets/${encodeURIComponent(id)}/close`, { method: 'POST' }))),
  );
}
