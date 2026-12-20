import prisma from '../utils/prisma';

export type WorkflowJourneyCompleteness = 'complete' | 'partial' | 'unknown';

export interface WorkflowJourneyRequest {
    id: string;
    tenantId: string | null;
    status: string;
    version: number;
    initialStatus: string | null;
}

const MAX_WORKFLOW_JOURNEY_EVENTS = 500;

export async function getRequestWorkflowJourney(request: WorkflowJourneyRequest) {
    if (!request.tenantId) return { completeness: 'unknown' as const, initialStatus: null, events: [] };
    const history = await prisma.workflowHistory.findMany({
        // A transition can commit between the detail read and this projection.
        where: { requestId: request.id, tenantId: request.tenantId, requestVersion: { lte: request.version } },
        select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            requestVersion: true,
            createdAt: true,
            source: true,
        },
        orderBy: [{ requestVersion: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        // Negative take selects the newest window in the requested ascending order.
        take: -MAX_WORKFLOW_JOURNEY_EVENTS,
    });

    let completeness: WorkflowJourneyCompleteness = 'unknown';
    if (history.length === 0) {
        // Empty history is complete only when the version and current configured
        // initial node agree; a legacy/direct-write terminal status is not inferred.
        if (request.version === 1 && request.initialStatus === request.status) completeness = 'complete';
    } else {
        const versions = history.map((event) => event.requestVersion);
        const continuous = history.every((event, index) => index === 0 || (
            event.requestVersion === history[index - 1].requestVersion + 1
            && event.fromStatus === history[index - 1].toStatus
        ));
        const reachesCurrent = history[history.length - 1].toStatus === request.status
            && versions[versions.length - 1] === request.version;
        const startsAtInitial = request.initialStatus !== null
            && history[0].fromStatus === request.initialStatus;
        // Version continuity, known initial status, and current-state agreement
        // are all required; never infer unrecorded transitions from today's graph.
        completeness = continuous && versions[0] === 2 && reachesCurrent
            && startsAtInitial && history.length < MAX_WORKFLOW_JOURNEY_EVENTS ? 'complete' : 'partial';
    }

    return {
        completeness,
        initialStatus: completeness === 'complete' ? history[0]?.fromStatus ?? request.initialStatus : null,
        events: history.map(({ id, fromStatus, toStatus, requestVersion, createdAt, source }) => ({
            id, fromStatus, toStatus, requestVersion, createdAt, source,
        })),
    };
}
