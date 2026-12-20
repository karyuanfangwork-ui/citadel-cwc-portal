import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import routes from '../routes/index';
import { errorHandler } from '../middleware/error.middleware';
import { config } from '../config';
import prisma from '../utils/prisma';
import { requestController } from '../controllers/request.controller';
import * as workflowJourneyService from '../services/requestWorkflowJourney.service';

const app = express();
// Serialize BigInt as number in JSON responses (Prisma BigInt fields)
app.set('json replacer', (_key: string, value: unknown) =>
  typeof value === 'bigint' ? Number(value) : value
);
app.set('query parser', 'extended');
app.use(express.json());
app.use('/api/v1', routes);
app.use(errorHandler);

const accessGateApp = express();
accessGateApp.set('json replacer', (_key: string, value: unknown) =>
  typeof value === 'bigint' ? Number(value) : value
);
accessGateApp.use(express.json());
accessGateApp.get('/requests/:id', (req, _res, next) => {
  const actor = req.header('x-test-actor');
  const actorProfiles: Record<string, Record<string, unknown>> = {
    'cross-tenant-admin': {
        id: 'cross-tenant-admin', email: 'cross-tenant-admin@test.local', tenantId: 'other-tenant',
        roles: ['ADMIN'], permissions: [], agentTeam: null,
    },
    'same-tenant-admin': {
      id: 'same-tenant-admin', email: 'same-tenant-admin@test.local', tenantId: testTenantId,
      roles: ['ADMIN'], permissions: [], agentTeam: null,
    },
    'team-agent': {
      id: 'team-agent', email: 'team-agent@test.local', tenantId: testTenantId,
      roles: ['AGENT'], permissions: [], agentTeam: testDeskCode,
    },
    'designated-approver': {
      id: testApproverId, email: 'designated-approver@test.local', tenantId: testTenantId,
      roles: ['END_USER'], permissions: [], agentTeam: null,
    },
  };
  (req as any).user = actorProfiles[actor ?? ''] ?? {
        id: 'unaffiliated-user', email: 'unaffiliated-user@test.local', tenantId: testTenantId,
        roles: ['END_USER'], permissions: [], agentTeam: null,
      };
  next();
}, requestController.getRequestById);
accessGateApp.use(errorHandler);

const TEST_EMAIL = 'test-request@test.com';
const TEST_PASSWORD = 'TestPass123!';

let authToken: string;
let testUserId: string;
let testTenantId: string;
let testRequestId: string;
let testApproverId: string;
let testDeskCode: string;
let serviceDeskId: string;
let requestTypeId: string;
let requestTypeFormVersion: number;

beforeAll(async () => {
  // Clean up any pre-existing test data
  await prisma.requestActivity.deleteMany({
    where: { request: { requester: { email: TEST_EMAIL } } },
  });
  await prisma.request.deleteMany({
    where: { requester: { email: TEST_EMAIL } },
  });
  await prisma.session.deleteMany({ where: { user: { email: TEST_EMAIL } } });
  await prisma.userRole.deleteMany({ where: { user: { email: TEST_EMAIL } } });
  await prisma.user.deleteMany({ where: { email: TEST_EMAIL } });

  // Use the seeded Get IT Help catalog item so this covers the real request path.
  const requestType = await prisma.requestType.findFirst({
    where: { code: 'GET_IT_HELP' },
    include: {
      serviceCategory: {
        include: { serviceDesk: true },
      },
    },
  });
  if (!requestType || !requestType.serviceCategory.serviceDesk.tenantId) {
    throw new Error('Get IT Help request type is not seeded with a tenant-scoped service desk.');
  }
  requestTypeId = requestType.id;
  requestTypeFormVersion = requestType.formConfigVersion!;
  testTenantId = requestType.serviceCategory.serviceDesk.tenantId;
  testDeskCode = requestType.serviceCategory.serviceDesk.code;
  serviceDeskId = requestType.serviceCategory.serviceDesk.id;

  // Create a tenant-scoped test user
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);
  const user = await prisma.user.upsert({
    where: { email: TEST_EMAIL },
    update: {},
    create: {
      email: TEST_EMAIL,
      passwordHash,
      firstName: 'Test',
      lastName: 'RequestUser',
      isActive: true,
      tenantId: requestType.serviceCategory.serviceDesk.tenantId,
    },
  });
  testUserId = user.id;

  const approver = await prisma.user.create({
    data: {
      email: `journey-approver-${crypto.randomUUID()}@test.local`,
      passwordHash: 'fixture-not-for-login',
      firstName: 'Journey',
      lastName: 'Approver',
      isActive: true,
      tenantId: testTenantId,
    },
  });
  testApproverId = approver.id;

  // Generate JWT with jti claim (required by auth middleware)
  const jti = crypto.randomUUID();
  authToken = jwt.sign(
    { userId: user.id, email: user.email, jti },
    config.jwt.secret,
    { expiresIn: '1h' }
  );

});

afterAll(async () => {
  await prisma.requestActivity.deleteMany({
    where: { request: { requester: { email: TEST_EMAIL } } },
  });
  await prisma.request.deleteMany({
    where: { requester: { email: TEST_EMAIL } },
  });
  await prisma.session.deleteMany({ where: { user: { email: TEST_EMAIL } } });
  await prisma.userRole.deleteMany({ where: { user: { email: TEST_EMAIL } } });
  await prisma.user.deleteMany({ where: { email: TEST_EMAIL } });
  if (testApproverId) await prisma.user.deleteMany({ where: { id: testApproverId } });
});

describe('POST /api/v1/requests', () => {
  it('creates a tenant-scoped Get IT Help request and returns 201', async () => {
    const res = await request(app)
      .post('/api/v1/requests')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        serviceDeskId,
        requestTypeId,
        formVersion: requestTypeFormVersion,
        summary: 'Get IT Help: Test request summary',
        description: '<p>Test request description</p>',
        priority: 'MEDIUM',
      });

    expect(res.status).toBe(201);
    const body = res.body.data ?? res.body;
    expect(body.request).toBeDefined();
    expect(body.request.tenantId).toBeDefined();
    expect(body.request.requestType.code).toBe('GET_IT_HELP');
    testRequestId = body.request.id;
    await prisma.requestApproval.create({
      data: { requestId: testRequestId, approverType: 'CFO', approverId: testApproverId },
    });
  });
});

describe('GET /api/v1/requests/:id', () => {
  it('gets a request by ID and returns 200', async () => {
    const res = await request(app)
      .get(`/api/v1/requests/${testRequestId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    const body = res.body.data ?? res.body;
    expect(body.request).toBeDefined();
    expect(body.request.id).toBe(testRequestId);
    expect(body.request.workflowJourney).toEqual(expect.objectContaining({
      completeness: expect.any(String),
      events: expect.any(Array),
    }));
  });

  it('returns the newest 500 transitions through the request snapshot, excluding later versions', async () => {
    await prisma.request.update({ where: { id: testRequestId }, data: { version: 502 } });
    await prisma.workflowHistory.createMany({
      data: Array.from({ length: 502 }, (_, i) => ({
        tenantId: testTenantId, requestId: testRequestId, requestVersion: i + 2,
        fromStatus: `STEP_${i}`, toStatus: `STEP_${i + 1}`, source: 'workflow',
      })),
    });
    const res = await request(app).get(`/api/v1/requests/${testRequestId}`).set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.request.version).toBe(502);
    const journey = res.body.data.request.workflowJourney;
    expect(journey.completeness).toBe('partial');
    expect(journey.events.map((event: { requestVersion: number }) => event.requestVersion))
      .toEqual(Array.from({ length: 500 }, (_, i) => i + 3));
  });

  it('does not project workflow history for an unaffiliated or cross-tenant actor', async () => {
    const journeySpy = jest.spyOn(workflowJourneyService, 'getRequestWorkflowJourney');
    try {
      for (const actor of ['unaffiliated-user', 'cross-tenant-admin']) {
        const res = await request(accessGateApp)
          .get(`/requests/${testRequestId}`)
          .set('x-test-actor', actor);
        expect(res.status).toBe(404);
        expect(res.body.data?.request).toBeUndefined();
      }
      expect(journeySpy).not.toHaveBeenCalled();
    } finally {
      journeySpy.mockRestore();
    }
  });

  it.each(['same-tenant-admin', 'team-agent', 'designated-approver'])(
    'projects the journey only after authorizing %s', async (actor) => {
      const journeySpy = jest.spyOn(workflowJourneyService, 'getRequestWorkflowJourney');
      try {
        const res = await request(accessGateApp)
          .get(`/requests/${testRequestId}`)
          .set('x-test-actor', actor);
        expect(res.status).toBe(200);
        expect(res.body.data.request.workflowJourney).toEqual(expect.objectContaining({
          completeness: expect.any(String),
          events: expect.any(Array),
        }));
        expect(journeySpy).toHaveBeenCalledTimes(1);
      } finally {
        journeySpy.mockRestore();
      }
    },
  );
});

describe('GET /api/v1/requests', () => {
  it('lists requests and returns 200 with at least one result', async () => {
    const res = await request(app)
      .get('/api/v1/requests')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    const body = res.body.data ?? res.body;
    const requests = body.requests ?? body;
    expect(Array.isArray(requests)).toBe(true);
    expect(requests.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects request without auth token with 401', async () => {
    const res = await request(app).get('/api/v1/requests');

    expect(res.status).toBe(401);
  });
});

describe('PUT /api/v1/requests/:id', () => {
  it('updates a request and returns 200', async () => {
    const res = await request(app)
      .put(`/api/v1/requests/${testRequestId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        summary: 'Updated test request summary',
        priority: 'HIGH',
      });

    expect(res.status).toBe(200);
    const body = res.body.data ?? res.body;
    expect(body.request).toBeDefined();
  });
});

describe('GET /api/v1/requests with requestTypeId filter', () => {
  it('returns only requests matching the given requestTypeId', async () => {
    const res = await request(app)
      .get('/api/v1/requests')
      .query({ requestTypeId })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    const body = res.body.data ?? res.body;
    const requests = body.requests ?? body;
    expect(Array.isArray(requests)).toBe(true);
    expect(requests.length).toBeGreaterThanOrEqual(1);
    // Every returned request must have the matching requestTypeId
    requests.forEach((r: any) => {
      expect(r.requestType?.id ?? r.requestTypeId).toBe(requestTypeId);
    });
  });

  it('returns empty list when no requests match the given requestTypeId', async () => {
    const nonExistentId = '00000000-0000-0000-0000-000000000000';
    const res = await request(app)
      .get('/api/v1/requests')
      .query({ requestTypeId: nonExistentId })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    const body = res.body.data ?? res.body;
    const requests = body.requests ?? body;
    expect(Array.isArray(requests)).toBe(true);
    expect(requests.length).toBe(0);
  });
});
