import { previewHistoricalHrCeo } from '../services/historicalHrCeoPreview.service';

const approval = { id: 'approval-7', requestId: 'request-7', approverId: '8665bbdf-9252-4cf5-a61f-86430d6630a3', approverType: 'CEO', status: 'APPROVED', comments: 'Approved', createdAt: new Date('2026-11-01'), updatedAt: new Date('2026-11-04') };
const request = {
  id: 'request-7', referenceNumber: 'HR-00007', tenantId: 'tenant-7', status: 'PENDING_CEO_APPROVAL', version: 2,
  deletedAt: null, executiveApproverId: null, executiveApproverRole: null, slaPausedAt: new Date(),
  assignedToId: 'hr-7', assignedTeam: 'HR', assignedTo: { tenantId: 'tenant-7', isActive: true, agentTeam: 'HR', roles: [{ role: { name: 'AGENT' } }] },
  requestType: { code: 'NEW_HIRING', workflow: { id: 'workflow-7', code: 'HR_RECRUITMENT' } }, serviceDesk: { code: 'HR' },
};
const db = {
  request: { findFirst: jest.fn() }, requestApproval: { findMany: jest.fn() },
  workflowHistory: { findMany: jest.fn() }, platformAuditEvent: { count: jest.fn() },
  workflowVersion: { findMany: jest.fn() }, workflowTransition: { findMany: jest.fn() },
  user: { findFirst: jest.fn() },
};
beforeEach(() => {
  jest.clearAllMocks(); db.request.findFirst.mockResolvedValue(request);
  db.requestApproval.findMany.mockResolvedValue([approval]);
  db.workflowHistory.findMany.mockResolvedValue([{ toStatus: 'PENDING_CEO_APPROVAL', source: 'route' }]);
  db.platformAuditEvent.count.mockResolvedValue(0);
  db.user.findFirst.mockResolvedValue({ id: 'ceo-7' });
  db.workflowVersion.findMany.mockResolvedValue([{ id: 'graph-7', version: 2, updatedAt: new Date('2026-11-04'), edges: [
    { id: 'decision-7', updatedAt: new Date('2026-11-04'), fromNode: { statusCode: 'PENDING_CEO_APPROVAL' }, toNode: { statusCode: 'CEO_APPROVED' }, allowedRoles: ['CEO'], allowedExecutiveRoles: [] },
    { id: 'follow-up-7', updatedAt: new Date('2026-11-04'), fromNode: { statusCode: 'CEO_APPROVED' }, toNode: { statusCode: 'JOB_POSTED' }, allowedRoles: ['AGENT'], allowedExecutiveRoles: [] },
  ] }]);
  db.workflowTransition.findMany.mockImplementation(async ({ where }: any) => where.toStatus === 'CEO_APPROVED'
    ? [{ id: 'policy-7', tenantId: null, workflowTypeId: 'workflow-7', updatedAt: new Date('2026-11-04'), allowedRoles: ['CEO'], allowedExecutiveRoles: [] }]
    : [{ id: 'follow-policy-7', tenantId: null, workflowTypeId: 'workflow-7', updatedAt: new Date('2026-11-04'), allowedRoles: ['AGENT'], allowedExecutiveRoles: [] }]);
});
test('exact tenant/reference preview returns evidence without invoking any writes', async () => {
  expect(await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).toEqual(expect.objectContaining({
    reference: 'HR-00007', eligible: true, reasons: [], requestId: 'request-7', departmentId: undefined, requesterId: undefined, expectedVersion: 2, approvalId: 'approval-7',
    targetStatus: 'CEO_APPROVED', workflowVersion: 2, evidenceHash: expect.stringMatching(/^[0-9a-f]{64}$/), applyEnabled: false,
  }));
  expect(db.request.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { referenceNumber: 'HR-00007', tenantId: 'tenant-7', deletedAt: null } }));
  expect(Object.keys(db).every(k => Object.keys((db as any)[k]).every(method => ['findFirst', 'findMany', 'count'].includes(method)))).toBe(true);
});
test('approval timestamp/content and compiled policy changes alter authorization evidence', async () => {
  const original = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  db.requestApproval.findMany.mockResolvedValueOnce([{ ...approval, updatedAt: new Date('2026-11-05') }]);
  const changedApproval = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  expect(changedApproval.evidenceHash).not.toBe(original.evidenceHash);
  db.workflowTransition.findMany.mockResolvedValueOnce([{ id: 'policy-8', tenantId: null, workflowTypeId: 'workflow-7', updatedAt: new Date('2026-11-04'), allowedRoles: ['CEO'], allowedExecutiveRoles: [] }]);
  const changedPolicy = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  expect(changedPolicy.evidenceHash).not.toBe(original.evidenceHash);
});
test('security-relevant request snapshot changes alter authorization evidence', async () => {
  const original = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  db.request.findFirst.mockResolvedValueOnce({ ...request, assignedToId: 'hr-8' });
  const changedAssignee = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  expect(changedAssignee.evidenceHash).not.toBe(original.evidenceHash);
  db.request.findFirst.mockResolvedValueOnce({ ...request, departmentId: 'department-8' });
  const changedDepartment = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  expect(changedDepartment.evidenceHash).not.toBe(original.evidenceHash);
});
test('missing or shadowed compiled HR follow-up denies recovery despite an active graph edge', async () => {
  const defaultPolicy = db.workflowTransition.findMany.getMockImplementation()!;
  db.workflowTransition.findMany.mockImplementation(async (args: any) => args.where.toStatus === 'JOB_POSTED'
    ? [] : defaultPolicy(args));
  const missing = await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007');
  expect(missing).toMatchObject({ eligible: false, applyEnabled: false });
  expect(missing.reasons).toContain('Effective compiled HR follow-up policy does not admit the assigned agent');
  db.workflowTransition.findMany.mockImplementation(async (args: any) => args.where.toStatus === 'JOB_POSTED'
    ? [{ id: 'tenant-policy', tenantId: 'tenant-7', workflowTypeId: 'workflow-7', allowedRoles: ['ADMIN'], allowedExecutiveRoles: [] },
      { id: 'global-policy', tenantId: null, workflowTypeId: 'workflow-7', allowedRoles: ['AGENT'], allowedExecutiveRoles: [] }]
    : defaultPolicy(args));
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
  db.workflowTransition.findMany.mockImplementation(async (args: any) => args.where.toStatus === 'JOB_POSTED'
    ? [{ id: 'tenant-global', tenantId: 'tenant-7', workflowTypeId: null, allowedRoles: ['ADMIN'], allowedExecutiveRoles: [] },
      { id: 'global-workflow', tenantId: null, workflowTypeId: 'workflow-7', allowedRoles: ['AGENT'], allowedExecutiveRoles: [] }]
    : defaultPolicy(args));
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
  db.workflowTransition.findMany.mockImplementation(async (args: any) => args.where.toStatus === 'CEO_APPROVED'
    ? [{ id: 'tenant-global', tenantId: 'tenant-7', workflowTypeId: null, allowedRoles: ['AGENT'], allowedExecutiveRoles: [] },
      { id: 'global-workflow', tenantId: null, workflowTypeId: 'workflow-7', allowedRoles: ['CEO'], allowedExecutiveRoles: [] }]
    : defaultPolicy(args));
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
});
test('rejects unsupported references before DB access', async () => {
  await expect(previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00009')).rejects.toThrow();
  expect(db.request.findFirst).not.toHaveBeenCalled();
});
test.each([
  ['other tenant', { tenantId: 'other' }], ['advanced request', { status: 'CEO_APPROVED' }],
  ['changed version', { version: 3 }], ['saved requester choice', { executiveApproverId: 'ceo-7' }],
  ['unpaused SLA', { slaPausedAt: null }], ['wrong desk', { serviceDesk: { code: 'IT' } }],
  ['inactive assignee', { assignedTo: { ...request.assignedTo, isActive: false } }],
  ['cross-tenant assignee', { assignedTo: { ...request.assignedTo, tenantId: 'other' } }],
])('fails closed on %s', async (_label, patch) => {
  db.request.findFirst.mockResolvedValue({ ...request, ...patch });
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
});
test('fails closed on duplicate approval, prior decision, conflicting policy, or replay marker', async () => {
  db.requestApproval.findMany.mockResolvedValue([]);
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
  db.requestApproval.findMany.mockResolvedValue([approval, approval]);
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
  db.requestApproval.findMany.mockResolvedValue([approval]);
  db.workflowHistory.findMany.mockResolvedValue([{ toStatus: 'CEO_APPROVED', source: 'normal' }]);
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
  db.workflowHistory.findMany.mockResolvedValue([{ toStatus: 'PENDING_CEO_APPROVAL', source: 'route' }]);
  db.workflowTransition.findMany.mockResolvedValueOnce([{ tenantId: 'tenant-7', allowedRoles: ['AGENT'], allowedExecutiveRoles: [] }]);
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
  db.platformAuditEvent.count.mockResolvedValue(1);
  expect((await previewHistoricalHrCeo(db as any, 'tenant-7', 'HR-00007')).eligible).toBe(false);
});
