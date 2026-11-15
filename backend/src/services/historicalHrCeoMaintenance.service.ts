import { Prisma } from '@prisma/client';
import { AppError } from '../middleware/error.middleware';
import prisma from '../utils/prisma';
import { previewHistoricalHrCeo } from './historicalHrCeoPreview.service';
import { executeWorkflowCommandInTransaction } from './workflowCommand.service';
import { PlatformAuditChainService } from './platformAuditChain.service';
import { assertHistoricalHrCeoOperator } from './historicalHrCeoOperator';
import { assertHistoricalHrCeoDatabase } from './historicalHrCeoDatabase';

const CEO_ID = '8665bbdf-9252-4cf5-a61f-86430d6630a3';
const SOURCE = 'hr.historical-ceo-reconciliation';
const ACTION = 'HR_HISTORICAL_CEO_RECONCILIATION';
const REFERENCES = new Set(['HR-00007', 'HR-00008']);
type Db = typeof prisma;
type Base = { tenantId: string; reference: string; actorId: string; expectedVersion: number; approvalId: string };
type Authorize = Base & { executorId: string; reason: string };
type Execute = Base & { authorizationId: string };

/** Maintenance writes require an explicit server opt-in, independently on both POST paths. */
export function assertHistoricalHrCeoMaintenanceEnabled() {
  if (process.env.HR_HISTORICAL_CEO_MAINTENANCE_ENABLED !== 'true') {
    throw new AppError('Historical HR CEO maintenance is disabled', 503);
  }
}
function assertScope(input: Base) {
  if (!input.tenantId || !input.actorId || !REFERENCES.has(input.reference)) throw new AppError('Historical reference not found', 404);
  if (input.expectedVersion !== 2 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.approvalId)) {
    throw new AppError('Exact version and approval ID required', 400);
  }
}
async function assertAdmin(tx: any, tenantId: string, id: string) {
  const user = await tx.user.findFirst({ where: { id, tenantId, isActive: true, roles: { some: { role: { name: 'ADMIN' } } } }, select: { id: true } });
  if (!user) throw new AppError('Active tenant administrator required', 403);
}
async function eligibleSnapshot(tx: any, input: Base) {
  const report = await previewHistoricalHrCeo(tx, input.tenantId, input.reference);
  if (!report.eligible || !report.requestId || report.expectedVersion !== input.expectedVersion ||
      report.approvalId !== input.approvalId || report.workflowVersion == null ||
      !report.evidenceHash || !/^[0-9a-f]{64}$/.test(report.evidenceHash)) {
    throw new AppError('Historical request or CEO approval evidence changed', 409);
  }
  return report;
}

/** Append-only authorizer proof. No request/approval/status mutation here. */
export async function authorizeHistoricalHrCeo(db: Db, input: Authorize) {
  assertHistoricalHrCeoMaintenanceEnabled();
  assertScope(input);
  assertHistoricalHrCeoOperator(input.actorId, 'AUTHORIZER');
  assertHistoricalHrCeoOperator(input.executorId, 'EXECUTOR');
  if (!input.executorId || input.executorId === input.actorId ||
      [input.actorId, input.executorId].includes(CEO_ID) || input.reason?.trim().length < 20 || input.reason.trim().length > 500) {
    throw new AppError('Distinct administrators and a 20–500 character reason are required', 400);
  }
  return db.$transaction(async (tx: any) => {
    await assertHistoricalHrCeoDatabase(tx);
    const report = await eligibleSnapshot(tx, input);
    if (input.actorId === report.requesterId || input.executorId === report.requesterId) throw new AppError('Requester cannot authorize or execute recovery', 403);
    await assertAdmin(tx, input.tenantId, input.actorId);
    await assertAdmin(tx, input.tenantId, input.executorId);
    if (await tx.historicalHrCeoAuthorization.findFirst({ where: { requestId: report.requestId } })) {
      throw new AppError('This request already has an immutable recovery authorization', 409);
    }
    const authorization = await tx.historicalHrCeoAuthorization.create({ data: {
      tenantId: input.tenantId, requestId: report.requestId, referenceNumber: input.reference,
      expectedVersion: input.expectedVersion, approvalId: input.approvalId, ceoId: CEO_ID,
      workflowVersion: report.workflowVersion, evidenceHash: report.evidenceHash!,
      authorizerId: input.actorId, executorId: input.executorId,
      reason: input.reason.trim(), expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    } });
    await tx.auditLog.create({ data: { tenantId: input.tenantId, userId: input.actorId, action: 'HR_HISTORICAL_CEO_RECOVERY_AUTHORIZED',
      resourceType: 'request', resourceId: report.requestId, newValues: { authorizationId: authorization.id,
        reference: input.reference, expectedVersion: 2, approvalId: input.approvalId, ceoId: CEO_ID,
        authorizerId: input.actorId, executorId: input.executorId, expiresAt: authorization.expiresAt.toISOString(), reason: input.reason.trim() } } });
    await PlatformAuditChainService.appendEvent({ tenantId: input.tenantId, departmentId: report.departmentId,
      actorId: input.actorId, action: 'HR_HISTORICAL_CEO_RECOVERY_AUTHORIZED', resourceType: 'request', resourceId: report.requestId,
      metadata: { authorizationId: authorization.id, reference: input.reference, expectedVersion: 2,
        approvalId: input.approvalId, ceoId: CEO_ID, authorizerId: input.actorId, executorId: input.executorId,
        expiresAt: authorization.expiresAt.toISOString(), reason: input.reason.trim() } }, tx);
    return { id: authorization.id, reference: input.reference, expiresAt: authorization.expiresAt, executorId: input.executorId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError('This request already has an immutable recovery authorization', 409);
    }
    throw error;
  });
}

/** One transaction: re-preview, validate immutable proof, status/SLA/history/activity/audit/outbox, platform chain. */
export async function executeHistoricalHrCeo(db: Db, input: Execute) {
  assertHistoricalHrCeoMaintenanceEnabled();
  assertScope(input);
  assertHistoricalHrCeoOperator(input.actorId, 'EXECUTOR');
  if (!input.authorizationId || input.actorId === CEO_ID) throw new AppError('Authorization ID and independent executor required', 403);
  return db.$transaction(async (tx: any) => {
    await assertHistoricalHrCeoDatabase(tx);
    const report = await eligibleSnapshot(tx, input);
    const proof = await tx.historicalHrCeoAuthorization.findFirst({ where: { id: input.authorizationId, tenantId: input.tenantId, requestId: report.requestId } });
    if (!proof || proof.tenantId !== input.tenantId || proof.requestId !== report.requestId ||
        proof.referenceNumber !== input.reference || proof.expectedVersion !== input.expectedVersion ||
        proof.approvalId !== input.approvalId || proof.ceoId !== CEO_ID ||
        proof.workflowVersion !== report.workflowVersion || proof.evidenceHash !== report.evidenceHash ||
        proof.authorizerId === input.actorId || proof.executorId !== input.actorId ||
        proof.expiresAt <= new Date() || input.actorId === report.requesterId || proof.authorizerId === report.requesterId) {
      throw new AppError('Exact, current, distinct-administrator authorization required', 409);
    }
    await assertAdmin(tx, input.tenantId, input.actorId);
    await assertAdmin(tx, input.tenantId, proof.authorizerId);
    const result = await executeWorkflowCommandInTransaction({
      requestId: report.requestId!, tenantId: input.tenantId,
      fromStatus: 'PENDING_CEO_APPROVAL', toStatus: 'CEO_APPROVED', expectedVersion: 2,
      recoveryAuthorizationId: proof.id, actorId: input.actorId, actorName: 'HR maintenance executor',
      source: SOURCE, slaTransition: 'RESUME',
      metadata: { authorizationId: proof.id, approvalId: input.approvalId, ceoId: CEO_ID,
        authorizerId: proof.authorizerId, executorId: input.actorId, reason: proof.reason,
        attribution: 'Recovery of prior CEO approval; not a new CEO decision or requester selection' },
    }, tx);
    await PlatformAuditChainService.appendEvent({ tenantId: input.tenantId, departmentId: report.departmentId,
      actorId: input.actorId, action: ACTION, resourceType: 'request', resourceId: report.requestId,
      oldValues: { status: 'PENDING_CEO_APPROVAL', version: 2 }, newValues: { status: 'CEO_APPROVED', version: result.version },
      metadata: { source: SOURCE, reference: input.reference, authorizationId: proof.id, approvalId: input.approvalId,
        ceoId: CEO_ID, authorizerId: proof.authorizerId, executorId: input.actorId, reason: proof.reason,
        historyId: result.historyId, attribution: 'Technical recovery; no new human decision' } }, tx);
    return { reference: input.reference, requestId: report.requestId, version: result.version, historyId: result.historyId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
}
