import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import router from '../routes/search.routes';
import { runWithTenant } from '../lib/tenant-context';

jest.mock('../middleware/auth.middleware', () => ({
    authenticate: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

const actor = { id: randomUUID(), tenantId: randomUUID(), roles: ['END_USER'], permissions: [] as string[] };
const app = express();
app.set('json replacer', (_key: string, value: unknown) => typeof value === 'bigint' ? Number(value) : value);
app.use((req, _res, next) => {
    Object.assign(req, { user: actor });
    void runWithTenant(actor.tenantId, async () => next());
});
app.use('/search', router);

it('keeps an empty search bounded and grouped', async () => {
    const response = await request(app).get('/search').expect(200);
    expect(response.body.data).toEqual({ requests: [], articles: [], users: [], services: [] });
});

const fixtures = process.env.SEARCH_FIXTURE_DB === 'cwc_search_test' ? describe : describe.skip;
fixtures('published catalogue (disposable cwc_search_test only)', () => {
    const db = new PrismaClient();
    const tenants = [actor.tenantId, randomUUID()];
    let verified = false;
    beforeAll(async () => {
        const [row] = await db.$queryRaw<{name: string}[]>`SELECT current_database() AS name`;
        expect(row.name).toBe('cwc_search_test');
        verified = true;
        for (const tenantId of tenants) {
            await db.tenant.create({ data: { id: tenantId, name: 'Search', slug: tenantId } });
            const dept = await db.department.create({ data: { tenantId, name: 'Tech', code: 'IT' } });
            const desk = await db.serviceDesk.create({ data: { tenantId, departmentId: dept.id, name: 'Tech', code: 'IT' } });
            const category = await db.serviceCategory.create({ data: { tenantId, serviceDeskId: desk.id, name: 'Hardware' } });
            const base = { tenantId, serviceCategoryId: category.id, lifecycleStatus: 'PUBLISHED' as const };
            await db.requestType.createMany({ data: [
                { ...base, name: 'Laptop' }, { ...base, name: 'Mouse' },
                { ...base, name: 'Draft', lifecycleStatus: 'DRAFT' },
                { ...base, name: 'Inactive', isActive: false },
                { ...base, name: 'Restricted', requiredRole: 'ADMIN' },
            ] });
            const type = await db.requestType.create({ data: { ...base, name: 'Staff' } });
            await db.catalogEntitlement.create({ data: { tenantId, requestTypeId: type.id, targetType: 'ROLE', targetId: 'AGENT' } });
        }
    });
    afterAll(async () => {
        if (verified) {
            const where = { tenantId: { in: tenants } };
            await db.catalogEntitlement.deleteMany({ where });
            await db.requestType.deleteMany({ where });
            await db.serviceCategory.deleteMany({ where });
            await db.serviceDesk.deleteMany({ where });
            await db.department.deleteMany({ where });
            await db.tenant.deleteMany({ where: { id: { in: tenants } } });
        }
        await db.$disconnect();
    });
    it('keeps team-only confidential results out of both search surfaces', async () => {
        const tenantId = actor.tenantId;
        const id = randomUUID();
        const email = `${id}@test.local`;
        await db.user.create({ data: { id, tenantId, email, firstName: 'Search', lastName: 'Test', passwordHash: 'disabled' } });
        Object.assign(actor, { agentTeam: 'IT' });
        try {
            await db.request.createMany({ data: [false, true].map(isConfidential => ({
                tenantId, requesterId: id, requesterEmail: email, referenceNumber: randomUUID(),
                assignedTeam: 'IT', summary: 'Visibility check', tags: [], isConfidential,
            })) });
            for (const path of ['/search', '/search/requests']) {
                const result = await request(app).get(path).query({ q: 'Visibility check' }).expect(200);
                expect(result.body.data.requests).toHaveLength(1);
                expect(result.body.data.requests[0].isConfidential).toBe(false);
            }
        } finally {
            Object.assign(actor, { agentTeam: null });
            await db.request.deleteMany({ where: { tenantId, requesterId: id } });
            await db.user.delete({ where: { id } });
        }
    });
    it('discovers published Executive Services types through the same permissions', async () => {
        const where = { tenantId: actor.tenantId };
        await db.serviceDesk.updateMany({ where, data: { code: 'ESM' } });
        try {
            const result = await request(app).get('/search/services?q=esm').expect(200);
            expect(result.body.data.services.map((s: { name: string }) => s.name)).toEqual(['Laptop', 'Mouse']);
        } finally {
            await db.serviceDesk.updateMany({ where, data: { code: 'IT' } });
        }
    });
    it('includes matching active entitlement rules but not a different required role', async () => {
        actor.roles = ['AGENT'];
        try {
            const page = await request(app).get('/search/services').expect(200);
            expect(page.body.data.services.map((s: {name: string}) => s.name)).toEqual(['Laptop', 'Mouse', 'Staff']);
        } finally {
            actor.roles = ['END_USER'];
        }
    });
    it('filters before paging and never accepts caller tenant or role overrides', async () => {
        const page = await request(app).get('/search/services').query({ limit: 1, tenantId: tenants[1], roles: 'ADMIN' }).expect(200);
        expect(page.body.data).toMatchObject({ services: [{ name: 'Laptop' }], hasMore: true });
        const next = await request(app).get('/search/services?offset=1').expect(200);
        expect(next.body.data).toMatchObject({ services: [{ name: 'Mouse' }], hasMore: false });
    });
    it('uses identical visibility and projections for desk, category and type matches', async () => {
        const picker = await request(app).get('/search/services?q=tech').expect(200);
        const search = await request(app).get('/search?q=hardware').expect(200);
        expect(search.body.data.services).toEqual(picker.body.data.services);
        expect(search.body.data.services.map((s: {name: string}) => s.name)).toEqual(['Laptop', 'Mouse']);
        expect(search.body.data).toMatchObject({ users: [], articles: [] });
        const specific = await request(app).get('/search?q=lap').expect(200);
        expect(specific.body.data.services).toEqual([picker.body.data.services[0]]);
        expect(specific.body.data.services[0]).not.toHaveProperty('formConfig');
    });
});
