import { authorizeHistoricalHrCeoRequest, executeHistoricalHrCeoRequest } from '../controllers/historicalHrCeoPreview.controller';
import { authorizeHistoricalHrCeo, executeHistoricalHrCeo } from '../services/historicalHrCeoMaintenance.service';
jest.mock('../services/historicalHrCeoMaintenance.service', () => ({ authorizeHistoricalHrCeo: jest.fn(), executeHistoricalHrCeo: jest.fn() }));
const tenant = '44444444-4444-4444-8444-444444444444';
const user = { id: '11111111-1111-4111-8111-111111111111', tenantId: tenant, roles: ['ADMIN'] };
const approvalId = '33333333-3333-4333-8333-333333333333';
const executorId = '22222222-2222-4222-8222-222222222222';
const authorizationId = '66666666-6666-4666-8666-666666666666';
const res = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn() });
const req = (body: any, overrides: any = {}) => ({ user, params: { reference: 'HR-00007' }, body, ...overrides });
const authorizeBody = { expectedVersion: 2, approvalId, executorId, reason: 'Independent approval for this ticket' };
const executeBody = { expectedVersion: 2, approvalId, authorizationId };
beforeEach(() => {
  jest.clearAllMocks();
  (authorizeHistoricalHrCeo as jest.Mock).mockResolvedValue({ id: authorizationId });
  (executeHistoricalHrCeo as jest.Mock).mockResolvedValue({ version: 3 });
});
test.each([
  ['unauthenticated', { user: undefined }, 403],
  ['non-admin', { user: { ...user, roles: ['AGENT'] } }, 403],
  ['missing tenant', { user: { ...user, tenantId: undefined } }, 403],
  ['cross-reference', { params: { reference: 'HR-00009' } }, 404],
])('both POST handlers reject %s before DB access', async (_label, patch, status) => {
  for (const [handler, body] of [[authorizeHistoricalHrCeoRequest, authorizeBody], [executeHistoricalHrCeoRequest, executeBody]] as const) {
    const next = jest.fn();
    await handler(req(body, patch) as any, res() as any, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: status }));
  }
  expect(authorizeHistoricalHrCeo).not.toHaveBeenCalled();
  expect(executeHistoricalHrCeo).not.toHaveBeenCalled();
});
test('authorizer and executor identities and tenant are derived from JWT, not JSON body', async () => {
  const next = jest.fn();
  const authRes = res(); const execRes = res();
  await authorizeHistoricalHrCeoRequest(req({ ...authorizeBody, tenantId: 'other' }) as any, authRes as any, next);
  await executeHistoricalHrCeoRequest(req({ ...executeBody, actorId: executorId }) as any, execRes as any, next);
  expect(next).toHaveBeenCalledTimes(2);
  expect(authorizeHistoricalHrCeo).not.toHaveBeenCalled();
  expect(executeHistoricalHrCeo).not.toHaveBeenCalled();
  next.mockClear();
  await authorizeHistoricalHrCeoRequest(req(authorizeBody) as any, authRes as any, next);
  await executeHistoricalHrCeoRequest(req(executeBody) as any, execRes as any, next);
  expect(next).not.toHaveBeenCalled();
  expect(authorizeHistoricalHrCeo).toHaveBeenCalledWith(expect.anything(), { ...authorizeBody, reference: 'HR-00007', actorId: user.id, tenantId: tenant });
  expect(executeHistoricalHrCeo).toHaveBeenCalledWith(expect.anything(), { ...executeBody, reference: 'HR-00007', actorId: user.id, tenantId: tenant });
  expect(authRes.status).toHaveBeenCalledWith(201);
  expect(execRes.json).toHaveBeenCalledWith({ status: 'success', data: { version: 3 } });
});
