import { authorizeHistoricalHrCeo, executeHistoricalHrCeo } from '../services/historicalHrCeoMaintenance.service';
import { previewHistoricalHrCeo } from '../services/historicalHrCeoPreview.service';
import { executeWorkflowCommandInTransaction } from '../services/workflowCommand.service';
import { PlatformAuditChainService } from '../services/platformAuditChain.service';

jest.mock('../services/historicalHrCeoPreview.service', () => ({ previewHistoricalHrCeo: jest.fn() }));
jest.mock('../services/workflowCommand.service', () => ({ executeWorkflowCommandInTransaction: jest.fn() }));
jest.mock('../services/platformAuditChain.service', () => ({ PlatformAuditChainService: { appendEvent: jest.fn() } }));
const CEO = '8665bbdf-9252-4cf5-a61f-86430d6630a3';
const authorizer = '11111111-1111-4111-8111-111111111111';
const executor = '22222222-2222-4222-8222-222222222222';
const approvalId = '33333333-3333-4333-8333-333333333333';
const tenant = '44444444-4444-4444-8444-444444444444';
const requestId = '55555555-5555-4555-8555-555555555555';
const proofId = '66666666-6666-4666-8666-666666666666';
const evidenceHash = 'a'.repeat(64);
const report = { eligible: true, expectedVersion: 2, approvalId, workflowVersion: 2, evidenceHash, requestId, departmentId: null, requesterId: 'requester-7', ceoId: CEO };
const proof = { id: proofId, requestId, tenantId: tenant, referenceNumber: 'HR-00007', expectedVersion: 2, approvalId, ceoId: CEO, authorizerId: authorizer, executorId: executor, reason: 'Independent business approval documented for this exact ticket', expiresAt: new Date(Date.now() + 3600000), workflowVersion: 2, evidenceHash };
const db: any = {
  $transaction: jest.fn(async (fn: any) => fn(db)),
  $queryRaw: jest.fn(async () => [{ name: 'help_center_hr_release_review_20261115', systemIdentifier: '7630663752696897570' }]),
  user: { findFirst: jest.fn(async ({ where }: any) => ({ id: where.id, tenantId: where.tenantId, isActive: true })) },
  historicalHrCeoAuthorization: { create: jest.fn(async () => proof), findFirst: jest.fn(async () => proof) },
  auditLog: { create: jest.fn(async () => ({})) },
  requestActivity: { create: jest.fn(async () => ({})) },
  $executeRaw: jest.fn(),
};
const auth = { tenantId: tenant, reference: 'HR-00007', actorId: authorizer, expectedVersion: 2, approvalId, executorId: executor, reason: proof.reason };
const exec = { tenantId: tenant, reference: 'HR-00007', actorId: executor, authorizationId: proofId, expectedVersion: 2, approvalId };
beforeEach(() => {
  jest.clearAllMocks();
  process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED = 'true';
  process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS = authorizer;
  process.env.HR_HISTORICAL_CEO_EXECUTOR_IDS = executor;
  process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID = '7630663752696897570';
  (previewHistoricalHrCeo as jest.Mock).mockResolvedValue(report);
  (executeWorkflowCommandInTransaction as jest.Mock).mockResolvedValue({ version: 3, historyId: 'history-7' });
  (PlatformAuditChainService.appendEvent as jest.Mock).mockResolvedValue('event-7');
  db.$queryRaw.mockResolvedValue([{ name: 'help_center_hr_release_review_20261115', systemIdentifier: '7630663752696897570' }]);
  db.historicalHrCeoAuthorization.findFirst.mockImplementation(async ({ where }: any) => where.id ? proof : null);
});
afterAll(() => {
  delete process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED;
  delete process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS;
  delete process.env.HR_HISTORICAL_CEO_EXECUTOR_IDS;
  delete process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID;
});
test('an enabled flag without designated operators still denies both mutation paths', async () => {
  delete process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS;
  delete process.env.HR_HISTORICAL_CEO_EXECUTOR_IDS;
  await expect(authorizeHistoricalHrCeo(db, auth)).rejects.toMatchObject({ statusCode: 403 });
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toMatchObject({ statusCode: 403 });
  expect(db.$transaction).not.toHaveBeenCalled();
});
test('malformed or mismatched designated operator IDs deny authorization', async () => {
  process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS = `${authorizer},not-a-uuid`;
  await expect(authorizeHistoricalHrCeo(db, auth)).rejects.toMatchObject({ statusCode: 403 });
  process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS = executor;
  await expect(authorizeHistoricalHrCeo(db, auth)).rejects.toMatchObject({ statusCode: 403 });
  expect(db.$transaction).not.toHaveBeenCalled();
});
test('wrong database identity denies both mutation paths before writes', async () => {
  db.$queryRaw.mockResolvedValue([{ name: 'help_center' }]);
  await expect(authorizeHistoricalHrCeo(db, auth)).rejects.toMatchObject({ statusCode: 503 });
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toMatchObject({ statusCode: 503 });
  expect(db.historicalHrCeoAuthorization.create).not.toHaveBeenCalled();
  expect(executeWorkflowCommandInTransaction).not.toHaveBeenCalled();
});
test('both mutation APIs fail closed when disabled', async () => {
  delete process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED;
  await expect(authorizeHistoricalHrCeo(db, auth)).rejects.toMatchObject({ statusCode: 503 });
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toMatchObject({ statusCode: 503 });
  expect(db.$transaction).not.toHaveBeenCalled();
});
test('authorizer binds immutable exact-ticket proof to a distinct active tenant admin, with atomic audit', async () => {
  await authorizeHistoricalHrCeo(db, auth);
  expect(db.historicalHrCeoAuthorization.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ requestId, tenantId: tenant, referenceNumber: auth.reference, approvalId, ceoId: CEO, authorizerId: authorizer, executorId: executor, expectedVersion: 2, evidenceHash, reason: auth.reason }) }));
  expect(PlatformAuditChainService.appendEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'HR_HISTORICAL_CEO_RECOVERY_AUTHORIZED', actorId: authorizer, resourceId: requestId }), db);
});
test('duplicate immutable proof prevents re-authorization without a second audit', async () => {
  db.historicalHrCeoAuthorization.findFirst.mockResolvedValue(proof);
  await expect(authorizeHistoricalHrCeo(db, auth)).rejects.toMatchObject({ statusCode: 409 });
  expect(db.historicalHrCeoAuthorization.create).not.toHaveBeenCalled();
  expect(PlatformAuditChainService.appendEvent).not.toHaveBeenCalled();
});
test('expired proof cannot be executed, even by the designated executor', async () => {
  db.historicalHrCeoAuthorization.findFirst.mockResolvedValue({ ...proof, expiresAt: new Date(0) });
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toMatchObject({ statusCode: 409 });
  expect(executeWorkflowCommandInTransaction).not.toHaveBeenCalled();
});
test('changed approval or workflow evidence invalidates the authorization', async () => {
  (previewHistoricalHrCeo as jest.Mock).mockResolvedValue({ ...report, evidenceHash: 'b'.repeat(64) });
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toMatchObject({ statusCode: 409 });
  expect(executeWorkflowCommandInTransaction).not.toHaveBeenCalled();
});
test('revoked administrator identity blocks the executor before command mutation', async () => {
  db.user.findFirst.mockResolvedValueOnce(null);
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toMatchObject({ statusCode: 403 });
  expect(executeWorkflowCommandInTransaction).not.toHaveBeenCalled();
});
test.each([
  ['self execution', { executorId: authorizer }], ['wrong reference', { reference: 'HR-00009' }],
  ['stale version', { expectedVersion: 3 }], ['wrong approval', { approvalId: 'other' }],
  ['missing approval', { approvalId: undefined }],
])('authorization refuses %s without writes', async (_name, patch) => {
  await expect(authorizeHistoricalHrCeo(db, { ...auth, ...patch } as any)).rejects.toThrow();
  expect(db.historicalHrCeoAuthorization.create).not.toHaveBeenCalled();
});
test('executor cannot self-authorize, cross tenant, stale, duplicate or use absent approval', async () => {
  for (const patch of [{ actorId: authorizer }, { tenantId: 'other' }, { expectedVersion: 3 }, { approvalId: 'other' }]) {
    await expect(executeHistoricalHrCeo(db, { ...exec, ...patch })).rejects.toThrow();
  }
  (previewHistoricalHrCeo as jest.Mock).mockResolvedValueOnce({ eligible: false });
  await expect(executeHistoricalHrCeo(db, exec)).rejects.toThrow();
  expect(executeWorkflowCommandInTransaction).not.toHaveBeenCalled();
});
test('exact executor keeps CEO approval untouched; command and recovery audit share transaction', async () => {
  await executeHistoricalHrCeo(db, exec);
  expect(executeWorkflowCommandInTransaction).toHaveBeenCalledWith(expect.objectContaining({ actorId: executor, recoveryAuthorizationId: proofId, fromStatus: 'PENDING_CEO_APPROVAL', toStatus: 'CEO_APPROVED', expectedVersion: 2, slaTransition: 'RESUME' }), db);
  expect(PlatformAuditChainService.appendEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'HR_HISTORICAL_CEO_RECONCILIATION', actorId: executor, resourceId: requestId }), db);
  expect(db.request?.updateMany).toBeUndefined();
  expect(db.requestApproval?.updateMany).toBeUndefined();
});
test('late chain failure discards staged status and preserves original approval', async () => {
  const persisted = { status: 'PENDING_CEO_APPROVAL', version: 2, approval: { id: approvalId, status: 'APPROVED' } };
  const staged = { ...persisted, approval: { ...persisted.approval } };
  const transactionalDb = { ...db, $transaction: jest.fn(async (callback: any) => {
    const result = await callback(db);
    Object.assign(persisted, staged); // Simulate commit only after callback succeeds.
    return result;
  }) };
  (executeWorkflowCommandInTransaction as jest.Mock).mockImplementationOnce(async () => {
    staged.status = 'CEO_APPROVED'; staged.version = 3;
    return { version: 3, historyId: 'history-7' };
  });
  (PlatformAuditChainService.appendEvent as jest.Mock).mockRejectedValueOnce(new Error('audit unavailable'));
  await expect(executeHistoricalHrCeo(transactionalDb as any, exec)).rejects.toThrow('audit unavailable');
  expect(persisted).toEqual({ status: 'PENDING_CEO_APPROVAL', version: 2, approval: { id: approvalId, status: 'APPROVED' } });
});
