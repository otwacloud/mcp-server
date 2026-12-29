import { describe, it, expect } from 'vitest';
import { registerTicketTools } from '../src/tools/tickets';
import { FakeOtwaClient, asOtwaClient, captureHandlers, resultText } from './_harness';

function setup(client: FakeOtwaClient) {
  const { server, handlers } = captureHandlers();
  registerTicketTools(server, asOtwaClient(client));
  return handlers;
}

describe('ticket tools', () => {
  it('otwa_list_tickets GETs /v1/tickets', async () => {
    const client = new FakeOtwaClient().on('GET /v1/tickets', [{ id: 't1', number: '20261209-001', status: 'new' }]);
    const result = await setup(client)['otwa_list_tickets']!({});
    expect(client.calls[0]).toMatchObject({ method: 'GET', path: '/v1/tickets' });
    expect(JSON.parse(resultText(result))[0].number).toBe('20261209-001');
  });

  it('otwa_get_ticket GETs one ticket, id encoded', async () => {
    const client = new FakeOtwaClient().on('GET /v1/tickets/a%2Fb', { id: 'a/b', replies: [] });
    await setup(client)['otwa_get_ticket']!({ id: 'a/b' });
    expect(client.calls[0]?.path).toBe('/v1/tickets/a%2Fb');
  });

  it('otwa_open_ticket POSTs the ticket with an idempotency key', async () => {
    const client = new FakeOtwaClient().on('POST /v1/tickets', { id: 't2', number: '20261209-002' });
    const body = { subject: 'Port 443 closed', message: 'Since 14:00 UTC nothing answers on 443.', department: 'technical', relatedServerId: 's1' };
    await setup(client)['otwa_open_ticket']!(body);
    expect(client.calls[0]).toMatchObject({ method: 'POST', path: '/v1/tickets', body, idempotent: true });
  });

  it('otwa_reply_ticket POSTs { message } to /reply', async () => {
    const client = new FakeOtwaClient().on('POST /v1/tickets/t1/reply', { id: 't1', status: 'customer_replied' });
    await setup(client)['otwa_reply_ticket']!({ id: 't1', message: 'Here is the traceroute.' });
    expect(client.calls[0]).toMatchObject({ method: 'POST', path: '/v1/tickets/t1/reply', body: { message: 'Here is the traceroute.' } });
  });

  it('otwa_close_ticket POSTs /close', async () => {
    const client = new FakeOtwaClient().on('POST /v1/tickets/t1/close', { id: 't1', status: 'closed' });
    const result = await setup(client)['otwa_close_ticket']!({ id: 't1' });
    expect(client.calls[0]).toMatchObject({ method: 'POST', path: '/v1/tickets/t1/close' });
    expect(JSON.parse(resultText(result)).status).toBe('closed');
  });
});
