import { agentDashboardQuerySchema } from '../agent-dashboard.validator';

function parse(query: Record<string, unknown>) {
  return agentDashboardQuerySchema.parse({ query }).query;
}

describe('agentDashboardQuerySchema', () => {
  it('applies defaults and trims search input', () => {
    expect(parse({ search: '  laptop ' })).toMatchObject({
      scope: 'mine', queue: 'open', page: 1, limit: 25, search: 'laptop', sort: 'updated-desc',
    });
  });

  it('parses explicit boolean strings and defaults to open', () => {
    expect(parse({ attentionOnly: 'true' })).toMatchObject({ attentionOnly: true, queue: 'open' });
    expect(parse({ attentionOnly: 'false' }).attentionOnly).toBe(false);
    expect(parse({}).attentionOnly).toBeUndefined();
  });

  it.each(['closed', 'all', 'unassigned'])('rejects attention on %s', (queue) => {
    expect(() => parse({ queue, attentionOnly: 'true' })).toThrow();
  });

  it.each([
    ['numeric boolean', { attentionOnly: '1' }],
    ['mixed case', { attentionOnly: 'True' }],
    ['empty boolean', { attentionOnly: '' }],
    ['duplicate boolean', { attentionOnly: ['true', 'false'] }],
    ['invalid scope', { scope: 'other' }],
    ['invalid queue', { queue: 'assigned' }],
    ['fractional page', { page: '1.5' }],
    ['unapproved page size', { limit: '200' }],
    ['too-long search', { search: 'x'.repeat(201) }],
    ['malformed request type ID', { requestTypeId: 'request-type' }],
    ['unknown query parameter', { serviceDeskCode: 'IT' }],
  ])('rejects %s', (_label, query) => {
    expect(() => parse(query)).toThrow();
  });
});
