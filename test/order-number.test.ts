import { describe, expect, it } from 'vitest';
import { orderNumber } from '../src/util/order-number';
import { SECRET_TOOLS, TOOL_ANNOTATIONS } from '../src/tools/_annotations';
import { needsPerson, questionFor } from '../src/tools/_wrap';

describe('changes and orders', () => {
  it('the same order keeps its number for ten minutes, another one gets its own', () => {
    const a = orderNumber('k', '/v1/x', { label: 'a' }, 1000);
    expect(orderNumber('k', '/v1/x', { label: 'a' }, 2000)).toBe(a);
    expect(orderNumber('k', '/v1/x', { label: 'b' }, 2000)).not.toBe(a);
    expect(orderNumber('k2', '/v1/x', { label: 'a' }, 2000)).not.toBe(a);
    expect(orderNumber('k', '/v1/x', { label: 'a' }, 1000 + 11 * 60_000)).not.toBe(a);
  });

  it('the question shows lists in full and hides secrets', () => {
    const q = questionFor('otwa_set_domain_nameservers', 'Set', { nameservers: ['ns1.bad.example', 'ns2.bad.example'], authCode: 'Zz9geheim' });
    expect(q).toMatch(/ns1\.bad\.example.*ns2\.bad\.example/);
    expect(q).not.toContain('geheim');
  });

  it('a tool that shows a password is not marked as harmless', () => {
    for (const n of SECRET_TOOLS) expect([TOOL_ANNOTATIONS[n].readOnlyHint, needsPerson(n)]).toEqual([false, true]);
  });
});
