import { executeWorkflowCommandInTransaction } from '../services/workflowCommand.service';
import { previewHistoricalHrCeo } from '../services/historicalHrCeoPreview.service';
jest.mock('../services/historicalHrCeoPreview.service', () => ({ previewHistoricalHrCeo: jest.fn() }));
const ceoId = '8665bbdf-9252-4cf5-a61f-86430d6630a3';
const tenantId = '44444444-4444-4444-8444-444444444444';
const requestId = '55555555-5555-4555-8555-555555555555';
const executor = '22222222-2222-4222-8222-222222222222';
const authorizer = '11111111-1111-4111-8111-111111111111';
const authorizationId = '66666666-6666-4666-8666-666666666666';
const approvalId = '33333333-3333-4333-8333-333333333333';
const evidenceHash = 'a'.repeat(64);
const snapshot = { id: requestId, referenceNumber: 'HR-00007', tenantId, departmentId: null, requesterId: 'requester-7',
  status: 'PENDING_CEO_APPROVAL', version: 2, executiveApproverId: null, executiveApproverRole: null,
  deletedAt: null, requestType: { code: 'NEW_HIRING' }, slaPausedAt: new Date(Date.now() - 60000),
  slaPauseDurationMs: BigInt(0), slaDueAt: new Date(Date.now() + 60000) };
const proof = { id: authorizationId, requestId, tenantId, referenceNumber: 'HR-00007', expectedVersion: 2,
  approvalId, ceoId, authorizerId: authorizer, executorId: executor, expiresAt: new Date(Date.now() + 3600000), workflowVersion: 2, evidenceHash };
const command: any = { requestId, tenantId, fromStatus: 'PENDING_CEO_APPROVAL', toStatus: 'CEO_APPROVED', expectedVersion: 2,
  actorId: executor, recoveryAuthorizationId: authorizationId, source: 'hr.historical-ceo-reconciliation',
  slaTransition: 'RESUME', metadata: { approvalId } };
const tx: any = {
  $queryRaw: jest.fn(),
  request: { findFirst: jest.fn(), updateMany: jest.fn() },
  historicalHrCeoAuthorization: { findFirst: jest.fn() },
  requestApproval: { findMany: jest.fn() },
  user: { findFirst: jest.fn() },
  workflowHistory: { create: jest.fn() }, requestActivity: { create: jest.fn() },
  auditLog: { create: jest.fn() }, outboxEvent: { create: jest.fn() },
};
beforeEach(() => {
  jest.clearAllMocks();
  process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED = 'true';
  process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS = authorizer;
  process.env.HR_HISTORICAL_CEO_EXECUTOR_IDS = executor;
  process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID = '7630663752696897570';
  (previewHistoricalHrCeo as jest.Mock).mockResolvedValue({ eligible: true, requestId, expectedVersion: 2, approvalId, workflowVersion: 2, evidenceHash });
  tx.$queryRaw.mockResolvedValue([{ name: 'help_center_hr_release_review_20261115', systemIdentifier: '7630663752696897570' }]);
  tx.request.findFirst.mockResolvedValue(snapshot);
  tx.request.updateMany.mockResolvedValue({ count: 1 });
  tx.historicalHrCeoAuthorization.findFirst.mockResolvedValue(proof);
  tx.requestApproval.findMany.mockResolvedValue([{ id: approvalId, approverId: ceoId, approverType: 'CEO', status: 'APPROVED' }]);
  tx.user.findFirst.mockResolvedValue({ id: executor });
  tx.workflowHistory.create.mockResolvedValue({ id: 'history-7' });
  tx.requestActivity.create.mockResolvedValue({}); tx.auditLog.create.mockResolvedValue({});
  tx.outboxEvent.create.mockResolvedValue({});
});
afterAll(() => {
  delete process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED;
  delete process.env.HR_HISTORICAL_CEO_AUTHORIZER_IDS;
  delete process.env.HR_HISTORICAL_CEO_EXECUTOR_IDS;
  delete process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID;
});
test('shared command rejects an unlisted executor even when a proof exists', async () => {
  delete process.env.HR_HISTORICAL_CEO_EXECUTOR_IDS;
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 403 });
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('shared command rejects a wrong database or changed approval/graph evidence', async () => {
  tx.$queryRaw.mockResolvedValueOnce([{ name: 'help_center' }]);
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 503 });
  (previewHistoricalHrCeo as jest.Mock).mockResolvedValueOnce({ eligible: true, requestId, expectedVersion: 2, approvalId, workflowVersion: 2, evidenceHash: 'b'.repeat(64) });
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 409 });
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('shared command cannot use a persisted proof while maintenance is disabled', async () => {
  delete process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED;
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 503 });
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('command independently rejects a changed graph or snapshot before any mutation', async () => {
  (previewHistoricalHrCeo as jest.Mock).mockResolvedValueOnce({ eligible: false, reasons: ['active graph changed'] });
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 409 });
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('command refuses an absent or duplicate approved CEO row even with a persisted proof', async () => {
  for (const rows of [[], [
    { id: approvalId, approverId: ceoId, approverType: 'CEO', status: 'APPROVED' },
    { id: 'other', approverId: ceoId, approverType: 'CEO', status: 'APPROVED' },
  ]]) {
    tx.requestApproval.findMany.mockResolvedValueOnce(rows);
    await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 409 });
  }
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('legacy caller-supplied historical CEO bypass is retired, even for the exact record', async () => {
  await expect(executeWorkflowCommandInTransaction({ ...command, recoveryAuthorizationId: undefined, historicalApprovalActorId: ceoId }, tx)).rejects.toMatchObject({ statusCode: 403 });
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test.each([
  ['missing proof', null], ['foreign tenant', { ...proof, tenantId: 'other' }],
  ['expired proof', { ...proof, expiresAt: new Date(0) }],
  ['self execution', { ...proof, authorizerId: executor }],
  ['wrong approval', { ...proof, approvalId: 'another' }],
])('command refuses %s without writes', async (_name, alteredProof) => {
  tx.historicalHrCeoAuthorization.findFirst.mockResolvedValue(alteredProof);
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 409 });
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('proof cannot be coupled with caller mutations, notification suppression or a different status', async () => {
  for (const patch of [{ requestPatch: { assignedToId: executor } }, { skipNotifications: true },
    { toStatus: 'CEO_REJECTED' }, { transactionMutations: async () => undefined }, { idempotencyKey: 'replay' }]) {
    await expect(executeWorkflowCommandInTransaction({ ...command, ...patch }, tx)).rejects.toMatchObject({ statusCode: 403 });
  }
  expect(tx.request.updateMany).not.toHaveBeenCalled();
});
test('exact proof commits only technical advancement and preserves null requester choice', async () => {
  const result = await executeWorkflowCommandInTransaction(command, tx);
  expect(result).toMatchObject({ version: 3, newStatus: 'CEO_APPROVED', historyId: 'history-7' });
  expect(tx.request.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: requestId, tenantId, status: 'PENDING_CEO_APPROVAL', version: 2 }), data: expect.not.objectContaining({ executiveApproverId: expect.anything() }) }));
  expect(tx.requestApproval.findMany).toHaveBeenCalledTimes(1);
  expect(tx.workflowHistory.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ actorId: executor, source: command.source }) }));
  expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  expect(tx.outboxEvent.create).toHaveBeenCalledTimes(1);
});
test('stale version and evidence-write errors reject the whole command', async () => {
  tx.request.updateMany.mockResolvedValueOnce({ count: 0 });
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toMatchObject({ statusCode: 409 });
  tx.auditLog.create.mockRejectedValueOnce(new Error('audit unavailable'));
  await expect(executeWorkflowCommandInTransaction(command, tx)).rejects.toThrow('audit unavailable');
});
