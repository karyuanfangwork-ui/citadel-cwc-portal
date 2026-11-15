/**
 * P04 Task 15: versioned, tenant-scoped workflow command boundary.
 *
 * Every request status change must pass through this service. Request state,
 * terminal/assignment/SLA fields, immutable history, activity, audit, outbox,
 * and idempotency result are committed or rolled back as one unit.
 */

import { createHash } from 'crypto';
import { Prisma } from '@prisma/client';
import { assertHrExecutiveTransition } from './hrExecutiveTransitionPolicy';
import { previewHistoricalHrCeo } from './historicalHrCeoPreview.service';
import { assertHistoricalHrCeoOperator } from './historicalHrCeoOperator';
import { assertHistoricalHrCeoDatabase } from './historicalHrCeoDatabase';
import { RequestStatus } from '../constants/requestStatusCompat';

import { AppError } from '../middleware/error.middleware';
import prisma from '../utils/prisma';
import { logger } from '../utils/logger';

export interface WorkflowCommand {
    requestId: string;
    tenantId: string;
    fromStatus: RequestStatus;
    toStatus: RequestStatus;
    expectedVersion: number;
    actorId?: string;
    actorName?: string;
    /** Retired local rehearsal input: always rejected by the shared command. */
    historicalApprovalActorId?: string;
    /** Persisted, immutable per-ticket authorization; validated again inside this transaction. */
    recoveryAuthorizationId?: string;
    source?: string;
    comment?: string;
    metadata?: Record<string, unknown>;
    /** Tenant-scoped key. A replay must have the same complete command hash. */
    idempotencyKey?: string;
    /** Additional scalar request changes committed with status/version. */
    requestPatch?: Record<string, unknown>;
    /** SLA clock mutation computed from the locked request snapshot. */
    slaTransition?: 'PAUSE' | 'RESUME';
    /** HTTP/request attribution for the mandatory transactional audit row. */
    audit?: {
        userEmail?: string;
        ipAddress?: string;
        userAgent?: string;
    };
    /** Additional domain writes that must commit/rollback with the command. */
    transactionMutations?: (
        tx: any,
        context: {
            requestId: string;
            tenantId: string;
            departmentId: string | null;
            newVersion: number;
            historyId: string;
            now: Date;
        },
    ) => Promise<void>;
    /** Create the outbox event but mark it published without delivering notifications. */
    skipNotifications?: boolean;
}

export interface WorkflowCommandResult {
    success: boolean;
    requestId: string;
    previousStatus: string;
    newStatus: string;
    version: number;
    idempotent: boolean;
    historyId: string;
}

const FORBIDDEN_PATCH_FIELDS = new Set([
    'id',
    'tenantId',
    'departmentId',
    'requesterId',
    'status',
    'version',
    'createdAt',
    'updatedAt',
    'deletedAt',
]);

function normalizeForHash(value: unknown): unknown {
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'bigint') return value.toString();
    if (Array.isArray(value)) return value.map(normalizeForHash);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([key, nested]) => [key, normalizeForHash(nested)]),
        );
    }
    return value;
}

function commandFingerprint(command: WorkflowCommand): string {
    const {
        idempotencyKey: _ignored,
        audit: _auditAttribution,
        transactionMutations: _transactionMutations,
        requestPatch = {},
        ...fingerprinted
    } = command;
    // Server-derived timestamps and network attribution can legitimately differ
    // when an HTTP request is retried. They must not turn the same logical
    // command into an idempotency conflict.
    const runtimeFields = new Set([
        'resolvedAt',
        'closedAt',
        'completedAt',
        'slaPausedAt',
        'slaPauseDurationMs',
        'slaDueAt',
    ]);
    const logicalPatch = Object.fromEntries(
        Object.entries(requestPatch).filter(([field]) => !runtimeFields.has(field)),
    );
    return createHash('sha256')
        .update(JSON.stringify(normalizeForHash({ ...fingerprinted, requestPatch: logicalPatch })))
        .digest('hex');
}

function replayResult(existing: {
    requestId: string;
    fromStatus: string;
    toStatus: string;
    result: Prisma.JsonValue;
}): WorkflowCommandResult {
    const payload = existing.result as unknown as Record<string, unknown>;
    return {
        success: true,
        requestId: existing.requestId,
        previousStatus: existing.fromStatus,
        newStatus: existing.toStatus,
        version: Number(payload.version),
        idempotent: true,
        historyId: String(payload.historyId ?? ''),
    };
}

/**
 * Execute a workflow command atomically.
 *
 * @throws AppError(404) for request/tenant mismatch (BOLA-safe)
 * @throws AppError(409) for stale version/status or idempotency mismatch
 */
export async function executeWorkflowCommandInTransaction(
    command: WorkflowCommand,
    tx: any,
): Promise<WorkflowCommandResult> {
    const {
        requestId,
        tenantId,
        fromStatus,
        toStatus,
        expectedVersion,
        actorId,
        actorName,
        historicalApprovalActorId,
        recoveryAuthorizationId,
        source = 'unknown',
        comment,
        metadata,
        idempotencyKey,
        requestPatch = {},
        slaTransition,
        audit,
        transactionMutations,
        skipNotifications,
    } = command;

    if (!tenantId) throw new AppError('Request not found', 404);
    for (const field of Object.keys(requestPatch)) {
        if (FORBIDDEN_PATCH_FIELDS.has(field)) {
            throw new AppError(`Workflow command cannot patch protected request field: ${field}`, 400);
        }
    }

    if (historicalApprovalActorId) throw new AppError('Legacy historical approval actor override is disabled', 403);
    if (recoveryAuthorizationId && process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED !== 'true') {
        throw new AppError('Historical HR CEO maintenance is disabled', 503);
    }
    if (recoveryAuthorizationId && (source !== 'hr.historical-ceo-reconciliation' ||
        fromStatus !== 'PENDING_CEO_APPROVAL' || toStatus !== 'CEO_APPROVED' || expectedVersion !== 2 ||
        !actorId || slaTransition !== 'RESUME' || idempotencyKey || transactionMutations ||
        skipNotifications || Object.keys(requestPatch).length)) {
        throw new AppError('Historical recovery command scope mismatch', 403);
    }
    const commandHash = commandFingerprint(command);
    const result = await (async () => {
        if (idempotencyKey) {
            const existing = await tx.workflowCommandResult.findUnique({
                where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
            });
            if (existing) {
                if (existing.commandHash !== commandHash) {
                    throw new AppError('Idempotency key conflict: key is bound to a different workflow command', 409);
                }
                return replayResult(existing);
            }
        }

        const current = await tx.request.findFirst({
            where: { id: requestId, tenantId },
            select: {
                id: true,
                referenceNumber: true,
                tenantId: true,
                requesterId: true,
                deletedAt: true,
                departmentId: true,
                status: true,
                version: true,
                executiveApproverId: true,
                executiveApproverRole: true,
                requestType: { select: { code: true } },
                slaPausedAt: true,
                slaPauseDurationMs: true,
                slaDueAt: true,
            },
        });
        if (!current) throw new AppError('Request not found', 404);
        let historicalRecovery = false;
        if (recoveryAuthorizationId) {
            await assertHistoricalHrCeoDatabase(tx);
            const proof = await tx.historicalHrCeoAuthorization.findFirst({ where: { id: recoveryAuthorizationId, tenantId, requestId } });
            if (!proof || proof.tenantId !== tenantId || proof.requestId !== requestId ||
                !['HR-00007', 'HR-00008'].includes(current.referenceNumber) ||
                proof.referenceNumber !== current.referenceNumber || proof.expectedVersion !== expectedVersion ||
                proof.ceoId !== '8665bbdf-9252-4cf5-a61f-86430d6630a3' ||
                proof.executorId !== actorId || proof.authorizerId === actorId ||
                proof.authorizerId === proof.ceoId || actorId === proof.ceoId || actorId === current.requesterId ||
                proof.expiresAt <= new Date() || current.deletedAt || current.version !== 2 ||
                current.status !== 'PENDING_CEO_APPROVAL' || current.requestType?.code !== 'NEW_HIRING' ||
                current.executiveApproverId || current.executiveApproverRole || metadata?.approvalId !== proof.approvalId) {
                throw new AppError('Historical recovery authorization or request snapshot changed', 409);
            }
            const evidence = await previewHistoricalHrCeo(tx, tenantId, current.referenceNumber);
            if (!evidence.eligible || evidence.requestId !== requestId || evidence.expectedVersion !== expectedVersion ||
                evidence.approvalId !== proof.approvalId || evidence.workflowVersion !== proof.workflowVersion ||
                !evidence.evidenceHash || evidence.evidenceHash !== proof.evidenceHash) {
                throw new AppError('Historical recovery graph or CEO evidence changed', 409);
            }
            const [rows, executor, authorizer] = await Promise.all([
                tx.requestApproval.findMany({ where: { requestId, approverType: { in: ['CEO', 'GROUP_DCEO'] } }, select: { id: true, approverId: true, approverType: true, status: true } }),
                tx.user.findFirst({ where: { id: actorId, tenantId, isActive: true, roles: { some: { role: { name: 'ADMIN' } } } }, select: { id: true } }),
                tx.user.findFirst({ where: { id: proof.authorizerId, tenantId, isActive: true, roles: { some: { role: { name: 'ADMIN' } } } }, select: { id: true } }),
            ]);
            if (!executor || !authorizer || rows.length !== 1 || rows[0].id !== proof.approvalId ||
                rows[0].approverId !== proof.ceoId || rows[0].approverType !== 'CEO' || rows[0].status !== 'APPROVED') {
                throw new AppError('Historical recovery approval or administrator identity changed', 409);
            }
            historicalRecovery = true;
            assertHistoricalHrCeoOperator(actorId!, 'EXECUTOR');
            assertHistoricalHrCeoOperator(proof.authorizerId, 'AUTHORIZER');
        }
        // Only the exact, independently authorized, already-approved decision may
        // use this path. Never fill the requester's null choice or claim a new CEO decision.
        if (!historicalRecovery) assertHrExecutiveTransition(current, toStatus, actorId ?? '', Boolean(transactionMutations));

        const now = new Date();
        const atomicPatch: Record<string, unknown> = { ...requestPatch };
        let slaActivity: Prisma.RequestActivityUncheckedCreateInput | undefined;

        if (slaTransition === 'PAUSE' && !current.slaPausedAt) {
            atomicPatch.slaPausedAt = now;
            slaActivity = {
                requestId,
                authorId: actorId ?? null,
                authorName: 'System',
                activityType: 'SYSTEM',
                message: 'SLA timer paused — request entered approval status',
                isSystemGenerated: true,
                metadata: { action: 'sla_pause', pausedAt: now.toISOString() },
            };
        } else if (slaTransition === 'RESUME' && current.slaPausedAt) {
            const pauseDurationMs = now.getTime() - current.slaPausedAt.getTime();
            const totalPauseMs = current.slaPauseDurationMs + BigInt(pauseDurationMs);
            atomicPatch.slaPausedAt = null;
            atomicPatch.slaPauseDurationMs = totalPauseMs;
            if (current.slaDueAt) {
                atomicPatch.slaDueAt = new Date(current.slaDueAt.getTime() + pauseDurationMs);
            }
            const pauseMinutes = Math.floor(pauseDurationMs / 60_000);
            slaActivity = {
                requestId,
                authorId: actorId ?? null,
                authorName: 'System',
                activityType: 'SYSTEM',
                message: `SLA timer resumed — approval decision made (paused ${Math.floor(pauseMinutes / 60)}h ${pauseMinutes % 60}m)`,
                isSystemGenerated: true,
                metadata: {
                    action: 'sla_resume',
                    pausedAt: current.slaPausedAt.toISOString(),
                    resumedAt: now.toISOString(),
                    pauseDurationMs,
                    totalPauseMs: totalPauseMs.toString(),
                },
            };
        }

        const changed = await tx.request.updateMany({
            where: {
                id: requestId,
                tenantId,
                status: fromStatus,
                version: expectedVersion,
            },
            data: {
                ...(atomicPatch as Prisma.RequestUpdateManyMutationInput),
                status: toStatus,
                version: { increment: 1 },
            },
        });

        if (changed.count !== 1) {
            // A concurrent same-key command may have committed while this
            // transaction waited for the request row lock.
            if (idempotencyKey) {
                const replay = await tx.workflowCommandResult.findUnique({
                    where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
                });
                if (replay) {
                    if (replay.commandHash !== commandHash) {
                        throw new AppError('Idempotency key conflict: key is bound to a different workflow command', 409);
                    }
                    return replayResult(replay);
                }
            }

            const exists = await tx.request.findFirst({
                where: { id: requestId, tenantId },
                select: { status: true, version: true },
            });
            if (!exists) throw new AppError('Request not found', 404);
            if (exists.status !== fromStatus) {
                throw new AppError(
                    `Request status conflict: expected ${fromStatus} but was ${exists.status}`,
                    409,
                );
            }
            throw new AppError(
                `WORKFLOW_VERSION_CONFLICT: expected version ${expectedVersion} but was ${exists.version}`,
                409,
            );
        }

        const newVersion = expectedVersion + 1;
        const history = await tx.workflowHistory.create({
            data: {
                tenantId,
                departmentId: current.departmentId,
                requestId,
                fromStatus,
                toStatus,
                actorId: actorId ?? null,
                actorName: actorName ?? null,
                source,
                comment: comment ?? null,
                metadata: (metadata ?? {}) as Prisma.InputJsonValue,
                requestVersion: newVersion,
                idempotencyKey: idempotencyKey ?? null,
            },
        });

        await tx.requestActivity.create({
            data: {
                requestId,
                authorId: actorId ?? null,
                authorName: actorName ?? 'System',
                authorRole: null,
                activityType: 'STATUS_CHANGE',
                message: `Status changed from ${fromStatus} to ${toStatus}`,
                isSystemGenerated: !actorId,
                metadata: { fromStatus, toStatus, source, version: newVersion },
            },
        });
        if (slaActivity) await tx.requestActivity.create({ data: slaActivity });

        await tx.auditLog.create({
            data: {
                tenantId,
                userId: actorId ?? null,
                userEmail: audit?.userEmail ?? null,
                action: 'STATUS_TRANSITION',
                resourceType: 'request',
                resourceId: requestId,
                ipAddress: audit?.ipAddress ?? null,
                userAgent: audit?.userAgent ?? null,
                oldValues: { status: fromStatus, version: expectedVersion },
                newValues: {
                    status: toStatus,
                    version: newVersion,
                    source,
                    comment: comment ?? null,
                    requestPatch: normalizeForHash(requestPatch),
                    slaTransition: slaTransition ?? null,
                } as Prisma.InputJsonValue,
            },
        });

        await tx.outboxEvent.create({
            data: {
                tenantId,
                departmentId: current.departmentId,
                eventType: 'REQUEST_STATUS_CHANGED',
                aggregateId: requestId,
                aggregateVersion: newVersion,
                payload: {
                    requestId,
                    tenantId,
                    departmentId: current.departmentId,
                    fromStatus,
                    toStatus,
                    version: newVersion,
                    actorId: actorId ?? null,
                    source,
                    timestamp: now.toISOString(),
                    ...(current.requestType?.code === 'NEW_HIRING' && ['PENDING_CEO_APPROVAL', 'PENDING_GROUP_DCEO_APPROVAL'].includes(toStatus) ? {
                        hrExecutiveApproverId: current.executiveApproverId,
                        hrExecutiveApproverRole: current.executiveApproverRole,
                    } : {}),
                },
            },
        });

        if (skipNotifications) {
            await tx.outboxEvent.updateMany({
                where: { aggregateId: requestId, aggregateVersion: newVersion, eventType: 'REQUEST_STATUS_CHANGED' },
                data: { status: 'PUBLISHED', published: true, publishedAt: new Date() },
            });
        }

        if (transactionMutations) {
            await transactionMutations(tx, {
                requestId,
                tenantId,
                departmentId: current.departmentId,
                newVersion,
                historyId: history.id,
                now,
            });
        }

        // A callback's presence is not evidence that it created/updated the
        // one selected executive's approval. Verify its effect before commit.
        if (!historicalRecovery && current.requestType?.code === 'NEW_HIRING' && (
            ['PENDING_CEO_APPROVAL', 'PENDING_GROUP_DCEO_APPROVAL'].includes(toStatus) ||
            (['PENDING_CEO_APPROVAL', 'PENDING_GROUP_DCEO_APPROVAL'].includes(fromStatus) &&
             ['CEO_APPROVED', 'CEO_REJECTED', 'GROUP_DCEO_APPROVED', 'GROUP_DCEO_REJECTED'].includes(toStatus))
        )) {
            const role = (toStatus === 'PENDING_CEO_APPROVAL' || fromStatus === 'PENDING_CEO_APPROVAL') ? 'CEO' : 'GROUP_DCEO';
            const expectedStatus = toStatus.startsWith('PENDING_') ? 'PENDING' : toStatus.endsWith('_REJECTED') ? 'REJECTED' : 'APPROVED';
            const approvals = await tx.requestApproval.findMany({
                where: { requestId, approverType: { in: ['CEO', 'GROUP_DCEO'] } },
                select: { approverId: true, approverType: true, status: true },
            });
            if (approvals.filter((approval: { approverId: string | null; approverType: string; status: string }) =>
                approval.approverId === current.executiveApproverId && approval.approverType === role && approval.status === expectedStatus).length !== 1 ||
                approvals.some((approval: { approverType: string; status: string }) => approval.approverType !== role && approval.status === 'PENDING')) {
                throw new AppError('HR executive approval must match the saved choice and current decision', 409);
            }
        }

        const resultPayload = {
            version: newVersion,
            historyId: history.id,
            fromStatus,
            toStatus,
        };
        if (idempotencyKey) {
            await tx.workflowCommandResult.create({
                data: {
                    tenantId,
                    departmentId: current.departmentId,
                    idempotencyKey,
                    commandHash,
                    requestId,
                    fromStatus,
                    toStatus,
                    result: resultPayload,
                },
            });
        }

        return {
            success: true,
            requestId,
            previousStatus: fromStatus,
            newStatus: toStatus,
            version: newVersion,
            idempotent: false,
            historyId: history.id,
        };
    })();

    logger.info(
        `executeWorkflowCommand: ${requestId} ${fromStatus} → ${toStatus} v${result.version} (source: ${source})`,
    );
    return result;
}

export async function executeWorkflowCommand(
    command: WorkflowCommand,
): Promise<WorkflowCommandResult> {
    return prisma.$transaction(
        (tx: any) => executeWorkflowCommandInTransaction(command, tx),
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
}