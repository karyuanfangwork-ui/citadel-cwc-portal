import { Request, Response } from 'express';

jest.mock('../utils/prisma', () => ({
  __esModule: true,
  default: {
    request: { findFirst: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn() },
    requestApproval: { count: jest.fn() },
    user: { findFirst: jest.fn() },
    requestActivity: { create: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock('../services/platformAuditChain.service', () => ({
  PlatformAuditChainService: { appendEvent: jest.fn() },
}));

import prisma from '../utils/prisma';
import { PlatformAuditChainService } from '../services/platformAuditChain.service';
import { overrideHrExecutiveApproverChoice, putHrExecutiveApproverChoice } from '../controllers/hrExecutiveChoice.controller';

const db = prisma as jest.Mocked<typeof prisma>;
const request = {
  id: '00000000-0000-0000-0000-000000000010', tenantId: '00000000-0000-0000-0000-000000000001',
  requesterId: '00000000-0000-0000-0000-000000000002', status: 'SUBMITTED', version: 1,
  executiveApproverId: null, executiveApproverRole: null, requestType: { code: 'NEW_HIRING' },
};
const body = { executiveApproverId: '00000000-0000-0000-0000-000000000003', executiveApproverRole: 'GROUP_DCEO', version: 1 };
const actor = { id: request.requesterId, tenantId: request.tenantId, firstName: 'Requester', lastName: 'Test' };

async function invoke(overrides: Record<string, unknown> = {}) {
  const req = { params: { id: request.id }, body: { ...body }, user: { ...actor }, ...overrides } as unknown as Request;
  const res = { json: jest.fn() } as unknown as Response;
  let error: any;
  await putHrExecutiveApproverChoice(req, res, (e: any) => { error = e; });
  await new Promise(resolve => setImmediate(resolve));
  return { error, res };
}

beforeEach(() => {
  jest.clearAllMocks();
  (db.request.findFirst as jest.Mock).mockResolvedValue(request);
  (db.requestApproval.count as jest.Mock).mockResolvedValue(0);
  (db.user.findFirst as jest.Mock).mockResolvedValue({ id: body.executiveApproverId, firstName: 'Alain', lastName: 'Test' });
  (db.request.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
  (db.request.findUnique as jest.Mock).mockResolvedValue({ ...request, executiveApproverId: body.executiveApproverId, executiveApproverRole: body.executiveApproverRole, version: 2 });
  (db.$transaction as jest.Mock).mockImplementation((fn: any) => fn(db));
});

test('requester selects an eligible executive with version CAS and audit in one transaction', async () => {
  const { error, res } = await invoke();
  expect(error).toBeUndefined();
  expect(db.request.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: request.id, tenantId: request.tenantId, version: 1, status: 'SUBMITTED' }),
    data: expect.objectContaining({ executiveApproverId: body.executiveApproverId, executiveApproverRole: 'GROUP_DCEO', version: { increment: 1 } }),
  }));
  expect(db.requestActivity.create).toHaveBeenCalled();
  expect((res.json as jest.Mock)).toHaveBeenCalled();
});

test.each([
  ['non-requester', { user: { ...actor, id: '00000000-0000-0000-0000-000000000011' } }, 403],
  ['self-selection', { body: { ...body, executiveApproverId: actor.id } }, 422],
  ['stale version', { body: { ...body, version: 2 } }, 409],
  ['invalid role', { body: { ...body, executiveApproverRole: 'CFO' } }, 400],
])('%s is rejected without mutation', async (_name, overrides, status) => {
  const { error } = await invoke(overrides);
  expect(error?.statusCode).toBe(status);
  expect(db.request.updateMany).not.toHaveBeenCalled();
});

test('missing target or already-routed request is rejected', async () => {
  (db.user.findFirst as jest.Mock).mockResolvedValue(null);
  expect((await invoke()).error?.statusCode).toBe(422);
  (db.request.findFirst as jest.Mock).mockResolvedValue({ ...request, status: 'PENDING_CEO_APPROVAL' });
  expect((await invoke()).error?.statusCode).toBe(409);
});

test('racing route prevents choice write via CAS and rolls back audit', async () => {
  (db.request.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
  expect((await invoke()).error?.statusCode).toBe(409);
  expect(db.requestActivity.create).not.toHaveBeenCalled();
});

describe('admin-approved Group DCEO override', () => {
  const admin = {
    id: '00000000-0000-0000-0000-000000000004',
    tenantId: request.tenantId,
    email: 'admin@test.local',
    firstName: 'Admin',
    lastName: 'Test',
    roles: ['ADMIN'],
    departmentIds: [],
  };
  const overrideBody = {
    executiveApproverId: body.executiveApproverId,
    version: 1,
    reason: 'Requester approved admin override to Group DCEO.',
    requesterApprovalConfirmed: true,
  };

  async function invokeOverride(overrides: Record<string, unknown> = {}) {
    const req = {
      params: { id: request.id }, body: { ...overrideBody }, user: { ...admin },
      ip: '127.0.0.1', get: jest.fn().mockReturnValue('test-agent'), ...overrides,
    } as unknown as Request;
    const res = { json: jest.fn() } as unknown as Response;
    let error: any;
    await overrideHrExecutiveApproverChoice(req, res, (e: any) => { error = e; });
    await new Promise(resolve => setImmediate(resolve));
    return { error, res };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    (db.request.findFirst as jest.Mock).mockResolvedValue(request);
    (db.requestApproval.count as jest.Mock).mockResolvedValue(0);
    (db.user.findFirst as jest.Mock).mockResolvedValue({ id: body.executiveApproverId, firstName: 'Deputy', lastName: 'CEO' });
    (db.request.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (db.requestActivity.create as jest.Mock).mockResolvedValue({ id: 'activity-1' });
    (db.auditLog.create as jest.Mock).mockResolvedValue({ id: 'audit-1' });
    (PlatformAuditChainService.appendEvent as jest.Mock).mockResolvedValue('platform-audit-1');
    (db.request.findUnique as jest.Mock).mockResolvedValue({
      ...request, executiveApproverId: body.executiveApproverId, executiveApproverRole: 'GROUP_DCEO', version: 2,
    });
    (db.$transaction as jest.Mock).mockImplementation((fn: any) => fn(db));
  });

  it('records the approved Group DCEO choice with CAS, activity, and tamper-evident audit atomically', async () => {
    const { error, res } = await invokeOverride();
    expect(error).toBeUndefined();
    expect(db.request.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: request.id, tenantId: request.tenantId, version: 1, status: 'SUBMITTED',
        executiveApproverId: null, executiveApproverRole: null,
      }),
      data: expect.objectContaining({
        executiveApproverId: body.executiveApproverId,
        executiveApproverRole: 'GROUP_DCEO',
        version: { increment: 1 },
      }),
    }));
    expect(db.requestActivity.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        requestId: request.id,
        authorRole: 'ADMIN_OVERRIDE',
        metadata: expect.objectContaining({
          overrideReason: overrideBody.reason,
          requesterApprovalConfirmed: true,
          executiveApproverRole: 'GROUP_DCEO',
        }),
      }),
    }));
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'HR_EXECUTIVE_APPROVER_OVERRIDE', resourceId: request.id }),
    }));
    expect(PlatformAuditChainService.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'HR_EXECUTIVE_APPROVER_OVERRIDE', resourceType: 'request', resourceId: request.id,
    }), db);
    expect((res.json as jest.Mock)).toHaveBeenCalled();
  });

  it('rejects non-admin actors before any mutation', async () => {
    const { error } = await invokeOverride({ user: { ...admin, roles: ['AGENT'] } });
    expect(error?.statusCode).toBe(403);
    expect(db.request.updateMany).not.toHaveBeenCalled();
  });

  it('allows an audited replacement only before routing and records the prior choice', async () => {
    const priorChoice = '00000000-0000-0000-0000-000000000099';
    (db.request.findFirst as jest.Mock).mockResolvedValue({
      ...request, executiveApproverId: priorChoice, executiveApproverRole: 'CEO',
    });
    const { error } = await invokeOverride();
    expect(error).toBeUndefined();
    expect(db.request.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ executiveApproverId: priorChoice, executiveApproverRole: 'CEO' }),
    }));
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        oldValues: { executiveApproverId: priorChoice, executiveApproverRole: 'CEO' },
      }),
    }));
  });

  it.each([
    ['already-created executive approval', null, 409],
    ['routed request', { ...request, status: 'PENDING_CEO_APPROVAL' }, 409],
    ['different request type', { ...request, requestType: { code: 'HR_QUESTION' } }, 422],
  ])('%s is rejected without mutation', async (_label, requestState, status) => {
    if (requestState === null) {
      (db.requestApproval.count as jest.Mock).mockResolvedValue(1);
    } else {
      (db.request.findFirst as jest.Mock).mockResolvedValue({ ...request, ...(requestState as object) });
    }
    const { error } = await invokeOverride();
    expect(error?.statusCode).toBe(status);
    expect(db.request.updateMany).not.toHaveBeenCalled();
    expect(db.requestActivity.create).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid or cross-tenant Group DCEO and a missing audit reason', async () => {
    (db.user.findFirst as jest.Mock).mockResolvedValue(null);
    expect((await invokeOverride()).error?.statusCode).toBe(422);
    expect(db.request.updateMany).not.toHaveBeenCalled();
    expect((await invokeOverride({ body: { ...overrideBody, reason: 'short', requesterApprovalConfirmed: false } })).error?.statusCode).toBe(400);
    expect(db.request.findFirst).toHaveBeenCalledTimes(1);
  });

  it('rolls back audit and activity when request version CAS fails', async () => {
    (db.request.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
    expect((await invokeOverride()).error?.statusCode).toBe(409);
    expect(db.requestActivity.create).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
    expect(PlatformAuditChainService.appendEvent).not.toHaveBeenCalled();
  });
});
