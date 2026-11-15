import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import app from '../app';
import prisma from '../utils/prisma';
import { config } from '../config';

const enabled = process.env.HR_HISTORICAL_HTTP_TEST === '1';
const run = enabled ? describe : describe.skip;
const key = 'HR_HISTORICAL_CEO_MAINTENANCE_ENABLED';
const authorizers = 'HR_HISTORICAL_CEO_AUTHORIZER_IDS';
const executors = 'HR_HISTORICAL_CEO_EXECUTOR_IDS';
const systemIdKey = 'HR_HISTORICAL_CEO_PG_SYSTEM_ID';
const saved = [process.env[key], process.env[authorizers], process.env[executors], process.env[systemIdKey]];

run('isolated authenticated historical HR CEO recovery', () => {
  let tenantId: string;
  let approvalId: string;
  let ticketId: string;
  let authorizer: { id: string; email: string };
  let executor: { id: string; email: string };
  let agent: { id: string; email: string };
  let assignedHrAgent: { id: string; email: string };
  let approvalBefore: unknown;
  let siblingBefore: string;
  const bearer = (user: { id: string; email: string }) => `Bearer ${jwt.sign({
    userId: user.id, email: user.email, jti: randomUUID(),
  }, config.jwt.secret, { expiresIn: '5m' })}`;
  const digest = (value: unknown) => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? item.toString() : item);
  const path = '/api/v1/requests/maintenance/historical-hr-ceo/HR-00008';

  beforeAll(async () => {
    const rows = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (process.env.NODE_ENV !== 'test' || rows[0]?.name !== 'help_center_hr_release_review_20261115') {
      throw new Error('Historical HTTP test requires the exact isolated restored database');
    }
    const system = await prisma.$queryRaw<Array<{ id: string }>>`SELECT system_identifier::text AS id FROM pg_control_system()`;
    if (!/^\d{10,20}$/.test(system[0]?.id ?? '')) throw new Error('Isolated PostgreSQL identity unavailable');
    process.env[systemIdKey] = system[0].id;
    const ticket = await prisma.request.findFirstOrThrow({ where: { referenceNumber: 'HR-00008' } });
    if (ticket.status !== 'PENDING_CEO_APPROVAL' || ticket.version !== 2 || !ticket.tenantId) throw new Error('Historical ticket snapshot is not pristine');
    ticketId = ticket.id; tenantId = ticket.tenantId;
    if (!ticket.assignedToId) throw new Error('Historical ticket has no HR assignee');
    assignedHrAgent = await prisma.user.findUniqueOrThrow({ where: { id: ticket.assignedToId }, select: { id: true, email: true } });
    const approval = await prisma.requestApproval.findMany({ where: { requestId: ticketId, approverType: 'CEO' } });
    if (approval.length !== 1 || approval[0].status !== 'APPROVED') throw new Error('Original CEO approval missing');
    approvalId = approval[0].id; approvalBefore = approval[0];
    const admins = await prisma.user.findMany({ where: { tenantId, isActive: true,
      NOT: { id: { in: [ticket.requesterId, approval[0].approverId!] } },
      roles: { some: { role: { name: 'ADMIN' } } } }, select: { id: true, email: true }, orderBy: { id: 'asc' }, take: 2 });
    agent = await prisma.user.findFirstOrThrow({ where: { tenantId, isActive: true,
      roles: { some: { role: { name: 'AGENT' } } },
      NOT: { roles: { some: { role: { name: 'ADMIN' } } } },
    }, select: { id: true, email: true } });
    if (admins.length !== 2) throw new Error('Distinct administrators unavailable');
    [authorizer, executor] = admins;
    siblingBefore = digest(await prisma.request.findFirstOrThrow({ where: { referenceNumber: 'HR-00007' } }));
    delete process.env[key];
    process.env[authorizers] = authorizer.id;
    process.env[executors] = executor.id;
  });

  afterAll(async () => {
    for (const [name, value] of [[key, saved[0]], [authorizers, saved[1]], [executors, saved[2]], [systemIdKey, saved[3]]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    await prisma.$disconnect();
  });

  test('JWT route rejects unauthenticated, non-admin, disabled and unsupported requests', async () => {
    const unauthorized = await request(app).get(`${path}/preview`);
    expect(unauthorized.status).toBe(401);
    const denied = await request(app).get(`${path}/preview`).set('Authorization', bearer(agent));
    expect(denied.status).toBe(403);
    const preview = await request(app).get(`${path}/preview`).set('Authorization', bearer(authorizer));
    expect(preview.status).toBe(200);
    expect(preview.body.data).toMatchObject({ eligible: true, applyEnabled: false, approvalId, expectedVersion: 2 });
    const disabled = await request(app).post(`${path}/authorize`).set('Authorization', bearer(authorizer))
      .send({ expectedVersion: 2, approvalId, executorId: executor.id, reason: 'Approved isolated HTTP test of historical recovery' });
    expect(disabled.status).toBe(503);
    const other = await request(app).post('/api/v1/requests/maintenance/historical-hr-ceo/HR-00009/authorize')
      .set('Authorization', bearer(authorizer)).send({ expectedVersion: 2, approvalId, executorId: executor.id, reason: 'Approved isolated HTTP test of historical recovery' });
    expect(other.status).toBe(404);
    expect(await prisma.historicalHrCeoAuthorization.count({ where: { requestId: ticketId } })).toBe(0);
  });

  test('distinct authenticated administrators authorize and execute exactly once', async () => {
    process.env[key] = 'true';
    const body = { expectedVersion: 2, approvalId, executorId: executor.id, reason: 'Approved isolated HTTP test of historical recovery' };
    const denied = await request(app).post(`${path}/authorize`).set('Authorization', bearer(agent)).send(body);
    expect(denied.status).toBe(403);
    const authorized = await request(app).post(`${path}/authorize`).set('Authorization', bearer(authorizer)).send(body);
    expect(authorized.status).toBe(201);
    const authorizationId = authorized.body.data.id as string;
    expect(authorizationId).toMatch(/^[0-9a-f-]{36}$/);
    const wrong = await request(app).post(`${path}/execute`).set('Authorization', bearer(authorizer))
      .send({ expectedVersion: 2, approvalId, authorizationId });
    expect(wrong.status).toBe(403);
    const executed = await request(app).post(`${path}/execute`).set('Authorization', bearer(executor))
      .send({ expectedVersion: 2, approvalId, authorizationId });
    expect(executed.status).toBe(200);
    expect(executed.body.data).toMatchObject({ reference: 'HR-00008', version: 3 });
    const replay = await request(app).post(`${path}/execute`).set('Authorization', bearer(executor))
      .send({ expectedVersion: 2, approvalId, authorizationId });
    expect(replay.status).toBe(409);
    const ticket = await prisma.request.findUniqueOrThrow({ where: { id: ticketId } });
    expect(ticket).toMatchObject({ status: 'CEO_APPROVED', version: 3, executiveApproverId: null, slaPausedAt: null });
    expect(digest(await prisma.requestApproval.findUniqueOrThrow({ where: { id: approvalId } }))).toBe(digest(approvalBefore));
    expect(digest(await prisma.request.findFirstOrThrow({ where: { referenceNumber: 'HR-00007' } }))).toBe(siblingBefore);
    expect(await prisma.workflowHistory.count({ where: { requestId: ticketId, source: 'hr.historical-ceo-reconciliation' } })).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { aggregateId: ticketId, aggregateVersion: 3 } })).toBe(1);
    const nextAction = await request(app).get(`/api/v1/requests/${ticketId}/available-transitions`)
      .set('Authorization', bearer(assignedHrAgent));
    expect(nextAction.status).toBe(200);
    expect(nextAction.body.data.transitions).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromStatus: 'CEO_APPROVED', toStatus: 'JOB_POSTED' }),
    ]));
  });
});
