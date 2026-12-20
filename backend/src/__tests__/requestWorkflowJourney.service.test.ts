import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockFindMany: any = jest.fn();
jest.mock('../utils/prisma', () => ({ __esModule: true, default: { workflowHistory: { findMany: mockFindMany } } }));

import { getRequestWorkflowJourney } from '../services/requestWorkflowJourney.service';

const request = { id: 'request-id', tenantId: 'tenant-id', status: 'DONE', version: 3, initialStatus: 'SUBMITTED' };

describe('request workflow journey projection', () => {
    beforeEach(() => { jest.clearAllMocks(); });

    it('queries exact request and tenant, orders events, and projects only safe fields', async () => {
        const createdAt = new Date('2026-01-01T00:00:00Z');
        mockFindMany.mockResolvedValue([
            { id: 'event-1', fromStatus: 'SUBMITTED', toStatus: 'IN_REVIEW', requestVersion: 2, createdAt, source: 'workflow', actorId: 'secret', comment: 'private', metadata: { secret: true } },
            { id: 'event-2', fromStatus: 'IN_REVIEW', toStatus: 'DONE', requestVersion: 3, createdAt, source: 'workflow', actorId: 'secret', comment: 'private', metadata: { secret: true } },
        ]);
        const result = await getRequestWorkflowJourney(request);
        expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: { requestId: request.id, tenantId: request.tenantId, requestVersion: { lte: request.version } },
            orderBy: [{ requestVersion: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            select: { id: true, fromStatus: true, toStatus: true, requestVersion: true, createdAt: true, source: true },
            take: -500,
        }));
        expect(result).toEqual({ completeness: 'complete', initialStatus: 'SUBMITTED', events: [
            { id: 'event-1', fromStatus: 'SUBMITTED', toStatus: 'IN_REVIEW', requestVersion: 2, createdAt, source: 'workflow' },
            { id: 'event-2', fromStatus: 'IN_REVIEW', toStatus: 'DONE', requestVersion: 3, createdAt, source: 'workflow' },
        ] });
        expect(JSON.stringify(result)).not.toMatch(/secret|private|metadata|actor/i);
    });

    it('labels gaps/current-status mismatches partial and legacy empty history unknown', async () => {
        mockFindMany.mockResolvedValue([{ id: 'e', fromStatus: 'A', toStatus: 'B', requestVersion: 4, createdAt: new Date(), source: 'workflow' }]);
        expect((await getRequestWorkflowJourney(request)).completeness).toBe('partial');
        mockFindMany.mockResolvedValue([
            { id: 'e1', fromStatus: 'A', toStatus: 'B', requestVersion: 2, createdAt: new Date(), source: 'workflow' },
            { id: 'e2', fromStatus: 'C', toStatus: 'DONE', requestVersion: 3, createdAt: new Date(), source: 'workflow' },
        ]);
        expect((await getRequestWorkflowJourney(request)).completeness).toBe('partial');
        mockFindMany.mockResolvedValue([]);
        expect((await getRequestWorkflowJourney({ ...request, version: 4 })).completeness).toBe('unknown');
        expect(await getRequestWorkflowJourney({ ...request, status: 'SUBMITTED', version: 1 })).toEqual({ completeness: 'complete', initialStatus: 'SUBMITTED', events: [] });
        expect(await getRequestWorkflowJourney({ ...request, status: 'CANCELLED', version: 1 })).toEqual({ completeness: 'unknown', initialStatus: null, events: [] });
    });

    it('does not query a UUID column with missing tenant scope', async () => {
        expect(await getRequestWorkflowJourney({ ...request, tenantId: null })).toEqual({ completeness: 'unknown', initialStatus: null, events: [] });
        expect(mockFindMany).not.toHaveBeenCalled();
    });

    it('bounds history at 500 events and marks a capped result partial', async () => {
        const history = Array.from({ length: 500 }, (_, index) => ({
            id: `event-${index}`,
            fromStatus: index === 0 ? 'SUBMITTED' : `STEP_${index}`,
            toStatus: index === 499 ? 'DONE' : `STEP_${index + 1}`,
            requestVersion: index + 2,
            createdAt: new Date(1_700_000_000_000 + index),
            source: index === 10 ? 'workflow_version_publish_remap' : 'workflow',
        }));
        mockFindMany.mockResolvedValue(history);

        const result = await getRequestWorkflowJourney({ ...request, version: 501 });

        expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: -500 }));
        expect(result.events).toHaveLength(500);
        expect(result.events[10].source).toBe('workflow_version_publish_remap');
        expect(result.completeness).toBe('partial');
    });
});
