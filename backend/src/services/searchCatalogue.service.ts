import type { PolicyPrincipal } from '../security/policy.types';
import prisma from '../utils/prisma';

// Mirror resolveRequestCreationPolicy and active catalogue rules in SQL, before
// pagination. Submission still revalidates the selected type and form version.
export async function searchCatalogue(principal: PolicyPrincipal, query: string, limit: number, offset = 0) {
    const { tenantId, roles, entityId, departmentIds = [], agentTeam } = principal;
    if (!tenantId) return { services: [], hasMore: false };
    const departments = agentTeam ? [...departmentIds, agentTeam] : departmentIds;
    const match = { contains: query, mode: 'insensitive' as const };
    const rows = await prisma.requestType.findMany({
        where: {
            tenantId, isActive: true, lifecycleStatus: 'PUBLISHED', formConfigVersion: { not: null },
            serviceCategory: {
                tenantId, isActive: true,
                serviceDesk: {
                    tenantId, isActive: true, departmentId: { not: null },
                    code: { in: ['IT', 'HR', 'FINANCE', 'ESM'] },
                },
            },
            AND: [
                { OR: [{ requiredRole: null }, { requiredRole: { in: roles } }] },
                { OR: [
                    { entitlements: { none: { isActive: true } } },
                    { entitlements: { some: {
                        tenantId, isActive: true,
                        OR: [
                            { targetType: 'ALL' },
                            { targetType: 'ROLE', targetId: { in: roles } },
                            { targetType: 'DEPARTMENT', targetId: { in: departments } },
                            { targetType: 'ENTITY', targetId: { in: entityId ? [entityId] : [] } },
                        ],
                    } } },
                ] },
            ],
            ...(query && { OR: [
                { name: match }, { description: match }, { code: match },
                { serviceCategory: { name: match } },
                { serviceCategory: { serviceDesk: { name: match } } },
                { serviceCategory: { serviceDesk: { code: match } } },
            ] }),
        },
        select: {
            id: true, name: true,
            serviceCategory: { select: {
                id: true, name: true,
                serviceDesk: { select: { id: true, code: true, name: true } },
            } },
        },
        orderBy: [{ serviceCategory: { serviceDesk: { name: 'asc' } } }, { name: 'asc' }, { id: 'asc' }],
        skip: offset, take: limit + 1,
    });
    return { services: rows.slice(0, limit), hasMore: rows.length > limit };
}
