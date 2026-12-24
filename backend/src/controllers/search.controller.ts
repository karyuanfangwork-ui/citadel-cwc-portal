import { Response } from 'express';
import { asyncHandler } from '../middleware/error.middleware';
import { AuthRequest } from '../middleware/auth.middleware';
import { policyService } from '../security/policy.service';
import { principalFromAuth } from '../security/resource-scope.service';
import { buildRequestListScope } from '../security/request-list-scope';

import prisma from '../utils/prisma';

import { searchCatalogue } from '../services/searchCatalogue.service';

function searchLimit(value: unknown) {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? Math.min(n, 50) : 10;
}

class SearchController {
    services = asyncHandler(async (req: AuthRequest, res: Response) => {
        const { q, limit, offset } = req.query;
        const skip = Number(offset);
        const data = await searchCatalogue(
            principalFromAuth(req.user!), typeof q === 'string' ? q.trim() : '', searchLimit(limit),
            Number.isSafeInteger(skip) && skip > 0 ? skip : 0,
        );
        res.json({ status: 'success', data });
    });

    globalSearch = asyncHandler(async (req: AuthRequest, res: Response) => {
        const { q, limit = '10' } = req.query;

        if (typeof q !== 'string' || !q.trim() || !req.user?.tenantId) {
            return res.json({
                status: 'success',
                data: {
                    requests: [],
                    articles: [],
                    users: [],
                    services: [],
                },
            });
        }

        const searchTerm = q.trim();
        const limitNum = searchLimit(limit);

        // P02-11: Use policy service for department-scoped visibility
        // instead of role-based confidentiality flag
        const principal = principalFromAuth(req.user!);
        const requestVisible = buildRequestListScope(principal);
        const kbVisible = policyService.buildVisibleWhere(principal, 'kb_article');

        // Search across multiple resources
        const [requests, articles, users, catalogue] = await Promise.all([
            // Search requests — department-scoped via policy
            prisma.request.findMany({
                where: {
                    AND: [requestVisible],
                    OR: [
                        { referenceNumber: { contains: searchTerm, mode: 'insensitive' } },
                        { summary: { contains: searchTerm, mode: 'insensitive' } },
                        { description: { contains: searchTerm, mode: 'insensitive' } },
                    ],
                },
                take: limitNum,
                include: {
                    serviceDesk: true,
                },
            }),
            // Search KB articles only for users authorized to access the KB.
            req.user!.permissions.includes('kb:manage')
                ? prisma.knowledgeBaseArticle.findMany({
                    where: {
                        isPublished: true,
                        deletedAt: null,
                        AND: [kbVisible],
                        OR: [
                            { title: { contains: searchTerm, mode: 'insensitive' } },
                            { content: { contains: searchTerm, mode: 'insensitive' } },
                        ],
                    },
                    take: limitNum,
                })
                : Promise.resolve([]),
            // Search users (admin/agent only) — no department filter needed
            req.user!.roles.includes('ADMIN') || req.user!.roles.includes('AGENT')
                ? prisma.user.findMany({
                    where: {
                        tenantId: principal.tenantId,
                        isActive: true,
                        OR: [
                            { email: { contains: searchTerm, mode: 'insensitive' } },
                            { firstName: { contains: searchTerm, mode: 'insensitive' } },
                            { lastName: { contains: searchTerm, mode: 'insensitive' } },
                        ],
                    },
                    take: limitNum,
                    select: {
                        id: true,
                        email: true,
                        firstName: true,
                        lastName: true,
                        department: true,
                    },
                })
                : [],
            searchCatalogue(principal, searchTerm, limitNum),
        ]);

        res.json({
            status: 'success',
            data: {
                requests,
                articles,
                users,
                services: catalogue.services,
            },
        });
    });

    searchRequests = asyncHandler(async (req: AuthRequest, res: Response) => {
        const { q, page = '1', limit = '10' } = req.query;

        const pageNum = parseInt(page as string, 10);
        const limitNum = parseInt(limit as string, 10);
        const skip = (pageNum - 1) * limitNum;

        // P02-11: Use policy service for department-scoped visibility
        const principal = principalFromAuth(req.user!);
        const where = buildRequestListScope(principal);

        if (q) {
            where.OR = [
                { referenceNumber: { contains: q as string, mode: 'insensitive' } },
                { summary: { contains: q as string, mode: 'insensitive' } },
                { description: { contains: q as string, mode: 'insensitive' } },
            ];
        }

        const [requests, total] = await Promise.all([
            prisma.request.findMany({
                where,
                skip,
                take: limitNum,
                include: {
                    serviceDesk: true,
                    requester: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                        },
                    },
                },
            }),
            prisma.request.count({ where }),
        ]);

        res.json({
            status: 'success',
            data: {
                requests,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    });

    searchArticles = asyncHandler(async (req: AuthRequest, res: Response) => {
        if (!req.user!.permissions.includes('kb:manage')) {
            return res.json({
                status: 'success',
                data: { articles: [], pagination: { page: 1, limit: 0, total: 0, totalPages: 0 } },
            });
        }

        const { q, page = '1', limit = '10' } = req.query;

        const pageNum = parseInt(page as string, 10);
        const limitNum = parseInt(limit as string, 10);
        const skip = (pageNum - 1) * limitNum;

        // P02-11: Use policy service for department-scoped KB visibility
        const principal = principalFromAuth(req.user!);
        const kbVisible = policyService.buildVisibleWhere(principal, 'kb_article');

        const where: any = {
            isPublished: true,
            deletedAt: null,
        };

        // Merge policy visibility conditions
        if (kbVisible.AND || kbVisible.OR) {
            where.AND = [
                ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
                kbVisible,
            ];
        }

        if (q) {
            const searchConditions = [
                { title: { contains: q as string, mode: 'insensitive' } },
                { content: { contains: q as string, mode: 'insensitive' } },
            ];
            if (where.AND) {
                where.AND = [...(Array.isArray(where.AND) ? where.AND : [where.AND]), { OR: searchConditions }];
            } else {
                where.OR = searchConditions;
            }
        }

        const [articles, total] = await Promise.all([
            prisma.knowledgeBaseArticle.findMany({
                where,
                skip,
                take: limitNum,
            }),
            prisma.knowledgeBaseArticle.count({ where }),
        ]);

        res.json({
            status: 'success',
            data: {
                articles,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    });

    searchUsers = asyncHandler(async (req: AuthRequest, res: Response) => {
        const { q, page = '1', limit = '10' } = req.query;

        const pageNum = parseInt(page as string, 10);
        const limitNum = parseInt(limit as string, 10);
        const skip = (pageNum - 1) * limitNum;

        const where: any = {
            isActive: true,
        };

        if (q) {
            where.OR = [
                { email: { contains: q as string, mode: 'insensitive' } },
                { firstName: { contains: q as string, mode: 'insensitive' } },
                { lastName: { contains: q as string, mode: 'insensitive' } },
            ];
        }

        const [users, total] = await Promise.all([
            prisma.user.findMany({
                where,
                skip,
                take: limitNum,
                select: {
                    id: true,
                    email: true,
                    firstName: true,
                    lastName: true,
                    department: true,
                    jobTitle: true,
                },
            }),
            prisma.user.count({ where }),
        ]);

        res.json({
            status: 'success',
            data: {
                users,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    });
}

export const searchController = new SearchController();
