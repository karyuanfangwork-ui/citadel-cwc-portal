import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { config } from '../config';
import routes from '../routes/request.routes';
import { errorHandler } from '../middleware/error.middleware';

const fixtureDb = process.env.REQUEST_DASHBOARD_TEST_DB;
const integration = fixtureDb ? describe : describe.skip;

integration('request dashboard (disposable PostgreSQL)', () => {
  const db = new PrismaClient();
  const app = express();
  app.set('json replacer', (_key: string, value: unknown) => typeof value === 'bigint' ? Number(value) : value);
  app.use('/requests', routes);
  app.use(errorHandler);
  const tenantId = randomUUID(), otherTenant = randomUUID(), owner = randomUUID(), other = randomUUID();
  const prefix = randomUUID().slice(0, 8);
  const token = jwt.sign({ userId: owner, jti: randomUUID() }, config.jwt.secret, { expiresIn: '1h' });
  const get = (suffix: string) => request(app).get(`/requests${suffix}`).set('Authorization', `Bearer ${token}`);
  let safe = false;
  const createdRoles: string[] = [];
  async function grant(name: string) {
    let role = await db.role.findUnique({ where: { name } });
    if (!role) {
      role = await db.role.create({ data: { name } });
      createdRoles.push(role.id);
    }
    await db.userRole.create({ data: { userId: owner, roleId: role.id } });
  }
  const row = (status: string, label: string) => ({
    tenantId, requesterId: owner, requesterEmail: `${owner}@test.local`, status,
    referenceNumber: `${prefix}-${label}`, summary: label, tags: [],
  });

  beforeAll(async () => {
    expect(fixtureDb).toMatch(/^cwc_request_dashboard_test$/);
    expect(await db.$queryRaw`SELECT current_database() AS name`).toEqual([{ name: fixtureDb }]);
    safe = true;
    await db.tenant.createMany({ data: [tenantId, otherTenant].map(id => ({ id, name: id, slug: id })) });
    await db.user.createMany({ data: [owner, other].map(id => ({
      id, tenantId, email: `${id}@test.local`, firstName: 'Test', lastName: 'Requester', passwordHash: 'disabled',
    })) });
  });
  afterAll(async () => {
    if (safe) {
      await db.request.deleteMany({ where: { tenantId: { in: [tenantId, otherTenant] } } });
      await db.requestType.deleteMany({ where: { tenantId } });
      await db.serviceCategory.deleteMany({ where: { tenantId } });
      await db.serviceDesk.deleteMany({ where: { tenantId } });
      await db.workflowTransition.deleteMany({ where: { tenantId } });
      await db.workflowType.deleteMany({ where: { code: prefix } });
      await db.userRole.deleteMany({ where: { userId: owner } });
      await db.role.deleteMany({ where: { id: { in: createdRoles } } });
      await db.user.deleteMany({ where: { tenantId } });
      await db.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenant] } } });
    }
    await db.$disconnect();
  });

  it('requires authentication and returns known zeros', async () => {
    await request(app).get('/requests/my-summary').expect(401);
    const { body } = await get('/my-summary').expect(200);
    expect(body.data).toEqual({ open: 0, needsAction: 0, completed: 0, asOf: expect.any(String) });
  });
  it.each(['bucket=invalid', 'bucket=all&status=RESOLVED', 'bucket=open&excludedStatuses=CANCELLED',
    `bucket=all&participantId=${owner}`, `bucket=open&requesterId=${other}`, 'bucket=open&bucket=all',
    'bucket=open&view=shared'])('rejects conflicting filters: %s', async query => {
    await get(`?${query}`).expect(400);
  });
  it('matches every page and action flag for ordinary and privileged requesters', async () => {
    const desk = await db.serviceDesk.create({ data: { tenantId, code: 'HR', name: 'HR' } });
    const category = await db.serviceCategory.create({ data: { tenantId, serviceDeskId: desk.id, name: 'Hiring' } });
    const workflow = await db.workflowType.create({ data: { code: prefix, name: 'Test', steps: { create: [
      { status: 'COMPLETED', label: 'Hired', displayOrder: 1, isFinal: true },
      { status: 'RESOLVED', label: 'Review', displayOrder: 2, isFinal: false },
      { status: 'CUSTOM_FINAL', label: 'Unknown', displayOrder: 3, isFinal: true },
    ] } } });
    const type = await db.requestType.create({ data: { tenantId, code: 'NEW_HIRING', name: 'Hire',
      serviceCategoryId: category.id, workflowTypeId: workflow.id } });
    const hr = { serviceDeskId: desk.id, requestTypeId: type.id };
    const recent = Array.from({ length: 50 }, (_, i) => row('RESOLVED', `recent-${i}`));
    await db.request.createMany({ data: recent });
    expect((await get('/my-summary').expect(200)).body.data.completed).toBe(50);
    const action = [
      { ...row('ACTION_REQUIRED', 'response'), assignedToId: owner, isConfidential: true, createdAt: new Date(0) },
      { ...row('SUBMITTED', 'choose'), ...hr },
    ];
    const active = [...action, { ...row('ACTION_REQUIRED', 'agent'), assignedToId: other },
      { ...row('IN_REVIEW', 'chosen'), ...hr, executiveApproverId: other, executiveApproverRole: 'CEO' as const },
      { ...row('RESOLVED', 'not-final'), ...hr }, { ...row('IN_PROGRESS', 'reopened'), resolvedAt: new Date() },
      ...['LOA_ACCEPTED', 'PAYMENT_COMPLETED', 'PAYMENT_CONFIRMED_FIN', 'PENDING_CEO_APPROVAL'].map(x => row(x, x))];
    const completed = [...recent, { ...row('COMPLETED', 'hired'), ...hr },
      ...['REIMBURSEMENT_CLOSED', 'TICKET_CLOSED_FIN', 'CHARGEBACK_COMPLETED', 'ONBOARDING_COMPLETED',
        'OFFBOARDING_COMPLETED'].map(x => row(x, x))];
    const all = [...completed, ...active, row('CANCELLED', 'cancel'), row('REJECTED', 'reject'),
      { ...row('CUSTOM_FINAL', 'unknown'), ...hr }];
    await db.request.createMany({ data: [...all.slice(recent.length),
      { ...row('RESOLVED', 'deleted'), deletedAt: new Date() }, { ...row('SUBMITTED', 'cross'), tenantId: otherTenant }] });
    await db.request.create({ data: { ...row('ACTION_REQUIRED', 'shared'), requesterId: other, assignedToId: owner,
      participants: { create: { userId: owner } } } });
    for (const admin of [false, true]) {
      if (admin) await grant('ADMIN');
      const { body } = await get(`/my-summary?requesterId=${other}`).expect(200);
      expect(body.data).toMatchObject({ open: active.length, needsAction: action.length, completed: completed.length });
      for (const [bucket, expected] of Object.entries({ open: active, completed, 'needs-action': action, all })) {
        const refs: string[] = [];
        for (let page = 1; page <= Math.ceil(expected.length / 10); page++) {
          const { data } = (await get(`?view=created&bucket=${bucket}&page=${page}&limit=10`).expect(200)).body;
          expect(data.pagination.total).toBe(expected.length);
          for (const item of data.requests) {
            refs.push(item.referenceNumber);
            expect(item.needsMyAction).toBe(action.some(a => a.referenceNumber === item.referenceNumber));
          }
        }
        expect(refs.sort()).toEqual(expected.map(item => item.referenceNumber).sort());
      }
    }
    expect((await get(`?participantId=${owner}`).expect(200)).body.data.requests[0].needsMyAction).toBe(false);
    const recentPage = (await get(`?requesterId=${owner}&bucket=all&limit=5`).expect(200)).body.data;
    expect(recentPage.requests).toHaveLength(5);
    expect(recentPage.pagination.total).toBe(all.length);

    await db.userRole.deleteMany({ where: { userId: owner } });
    const managerTask = await db.request.create({ data: { ...row('PENDING_MANAGER_REVIEW', 'manager'), ...hr,
      approvals: { create: { approverType: 'HIRING_MANAGER', approverId: owner } } } });
    const count = async () => (await get('/my-summary').expect(200)).body.data.needsAction;
    const edge = await db.workflowTransition.create({ data: { tenantId, workflowTypeId: workflow.id,
      fromStatus: managerTask.status, toStatus: 'MANAGER_APPROVED', allowedRoles: ['HIRING_MANAGER'] } });
    expect(await count()).toBe(action.length);
    await grant('HIRING_MANAGER');
    expect(await count()).toBe(action.length + 1);
    await db.workflowTransition.update({ where: { id: edge.id }, data: { isActive: false } });
    expect(await count()).toBe(action.length);
    await db.workflowTransition.update({ where: { id: edge.id }, data: { isActive: true } });
    await db.requestApproval.updateMany({ where: { requestId: managerTask.id }, data: { approverId: other } });
    expect(await count()).toBe(action.length);
  });
});
