import { AppError } from '../middleware/error.middleware';
import prisma from '../utils/prisma';
import { createHash } from 'crypto';

const REFERENCES = ['HR-00007', 'HR-00008'] as const;
const HISTORICAL_CEO_ID = '8665bbdf-9252-4cf5-a61f-86430d6630a3';
const RECOVERY_SOURCE = 'hr.historical-ceo-reconciliation';
const RECOVERY_ACTION = 'HR_HISTORICAL_CEO_RECONCILIATION';

type ReadDb = Pick<typeof prisma, 'request' | 'requestApproval' | 'workflowHistory' | 'workflowVersion' | 'workflowTransition' | 'platformAuditEvent' | 'user'>;

/** Technical evidence only. Eligibility never constitutes approval to apply a recovery. */
export async function previewHistoricalHrCeo(db: ReadDb, tenantId: string, reference: string) {
  if (!tenantId || !REFERENCES.includes(reference as typeof REFERENCES[number])) throw new AppError('Historical preview is not available for this reference', 404);
  const reasons: string[] = [];
  const request = await db.request.findFirst({
    where: { referenceNumber: reference, tenantId, deletedAt: null },
    select: {
      id: true, referenceNumber: true, tenantId: true, departmentId: true, requesterId: true, status: true, version: true, deletedAt: true,
      executiveApproverId: true, executiveApproverRole: true, slaPausedAt: true,
      slaDueAt: true, slaPauseDurationMs: true,
      assignedToId: true, assignedTeam: true,
      assignedTo: { select: { isActive: true, tenantId: true, agentTeam: true, roles: { select: { role: { select: { name: true } } } } } },
      requestType: { select: { code: true, workflow: { select: { id: true, code: true } } } },
      serviceDesk: { select: { code: true } },
    },
  });
  if (!request) return { reference, eligible: false, reasons: ['Request not found in operator tenant'], applyEnabled: false };
  if (request.referenceNumber !== reference || request.tenantId !== tenantId || request.deletedAt ||
      request.status !== 'PENDING_CEO_APPROVAL' || request.version !== 2 || request.executiveApproverId ||
      request.executiveApproverRole || !request.slaPausedAt || request.requestType?.code !== 'NEW_HIRING' ||
      !request.assignedToId || request.assignedTeam?.trim().toUpperCase() !== 'HR' ||
      !request.assignedTo?.isActive || request.assignedTo.tenantId !== tenantId ||
      request.assignedTo.agentTeam?.trim().toUpperCase() !== 'HR' ||
      !request.assignedTo.roles.some(r => ['AGENT', 'ADMIN'].includes(r.role.name)) ||
      request.requestType.workflow?.code !== 'HR_RECRUITMENT' || request.serviceDesk?.code !== 'HR') {
    reasons.push('Request no longer matches the historical pending HR snapshot');
  }
  const approvals = await db.requestApproval.findMany({
    where: { requestId: request.id, approverType: { in: ['CEO', 'GROUP_DCEO'] } },
  });
  const approval = approvals.length === 1 && approvals[0].approverType === 'CEO' &&
    approvals[0].approverId === HISTORICAL_CEO_ID && approvals[0].status === 'APPROVED' ? approvals[0] : null;
  if (!approval) reasons.push('Exactly one approved historical CEO row is required');
  const ceo = await db.user.findFirst({ where: { id: HISTORICAL_CEO_ID, tenantId, isActive: true, roles: { some: { role: { name: 'CEO' } } } }, select: { id: true } });
  if (!ceo) reasons.push('Historical CEO identity or role differs');
  const history = await db.workflowHistory.findMany({ where: { requestId: request.id }, select: { toStatus: true, source: true } });
  if (!history.some(h => h.toStatus === 'PENDING_CEO_APPROVAL') ||
      history.some(h => ['CEO_APPROVED', 'CEO_REJECTED', 'GROUP_DCEO_APPROVED', 'GROUP_DCEO_REJECTED'].includes(h.toStatus) || h.source === RECOVERY_SOURCE)) {
    reasons.push('Routing history absent or executive decision/recovery already recorded');
  }
  const replayCount = await db.platformAuditEvent.count({ where: { tenantId, resourceType: 'request', resourceId: request.id, action: RECOVERY_ACTION } });
  if (replayCount) reasons.push('Recovery audit marker already exists');
  const workflowId = request.requestType?.workflow?.id;
  const active = workflowId ? await db.workflowVersion.findMany({ where: { workflowTypeId: workflowId, status: 'ACTIVE' }, select: {
    id: true, version: true, updatedAt: true, edges: { select: { id: true, updatedAt: true,
      fromNode: { select: { statusCode: true } }, toNode: { select: { statusCode: true } },
      allowedRoles: true, allowedExecutiveRoles: true } },
  } }) : [];
  const edges = active[0]?.edges ?? [];
  const decision = edges.filter(e => e.fromNode.statusCode === 'PENDING_CEO_APPROVAL' && e.toNode.statusCode === 'CEO_APPROVED');
  const followUp = edges.filter(e => e.fromNode.statusCode === 'CEO_APPROVED' && e.toNode.statusCode === 'JOB_POSTED');
  if (active.length !== 1 || decision.length !== 1 || ![...decision[0].allowedRoles, ...decision[0].allowedExecutiveRoles].includes('CEO') ||
      followUp.length !== 1 || !followUp[0].allowedRoles.some(role => ['AGENT', 'ADMIN'].includes(role))) {
    reasons.push('Active HR graph differs from the expected CEO and HR follow-up path');
  }
  // Match canActorTransition's exact scope precedence, including tenant/global
  // rules that can shadow an otherwise valid global/workflow graph edge.
  const scopes = [
    { tenantId, workflowTypeId: workflowId },
    { tenantId, workflowTypeId: null },
    { tenantId: null, workflowTypeId: workflowId },
    { tenantId: null, workflowTypeId: null },
  ];
  const policyScopes = scopes.map(({ tenantId: scopeTenant, workflowTypeId }) => ({ tenantId: scopeTenant, workflowTypeId }));
  const compiled = workflowId ? await db.workflowTransition.findMany({ where: {
    fromStatus: 'PENDING_CEO_APPROVAL', toStatus: 'CEO_APPROVED', isActive: true,
    OR: policyScopes,
  }, select: { id: true, tenantId: true, workflowTypeId: true, updatedAt: true, allowedRoles: true, allowedExecutiveRoles: true } }) : [];
  const selectEffective = (rows: typeof compiled) => scopes.map(scope => rows.find(row =>
    row.tenantId === scope.tenantId && row.workflowTypeId === scope.workflowTypeId)).find(Boolean);
  const selected = selectEffective(compiled);
  if (!selected || ![...selected.allowedRoles, ...selected.allowedExecutiveRoles].includes('CEO')) reasons.push('Effective compiled CEO policy differs');
  const followUpCompiled = workflowId ? await db.workflowTransition.findMany({ where: {
    fromStatus: 'CEO_APPROVED', toStatus: 'JOB_POSTED', isActive: true,
    OR: policyScopes,
  }, select: { id: true, tenantId: true, workflowTypeId: true, updatedAt: true, allowedRoles: true, allowedExecutiveRoles: true } }) : [];
  const followUpPolicy = selectEffective(followUpCompiled);
  const assigneeRoles = request.assignedTo?.roles.map(r => r.role.name) ?? [];
  if (!followUpPolicy || !followUpPolicy.allowedRoles.some(role => assigneeRoles.includes(role) && ['AGENT', 'ADMIN'].includes(role))) {
    reasons.push('Effective compiled HR follow-up policy does not admit the assigned agent');
  }
  // Bind authorization to the complete security-relevant request snapshot, the
  // original approval content/timestamps, and the exact published decision/follow-
  // up edges and selected compiled policies, not just status/version.
  const requestSnapshot = {
    id: request.id,
    referenceNumber: request.referenceNumber,
    tenantId: request.tenantId,
    departmentId: request.departmentId,
    requesterId: request.requesterId,
    status: request.status,
    version: request.version,
    deletedAt: request.deletedAt,
    executiveApproverId: request.executiveApproverId,
    executiveApproverRole: request.executiveApproverRole,
    slaPausedAt: request.slaPausedAt,
    slaDueAt: request.slaDueAt,
    slaPauseDurationMs: request.slaPauseDurationMs?.toString(),
    assignedToId: request.assignedToId,
    assignedTeam: request.assignedTeam,
    assignedTo: request.assignedTo ? {
      isActive: request.assignedTo.isActive,
      tenantId: request.assignedTo.tenantId,
      agentTeam: request.assignedTo.agentTeam,
      roles: request.assignedTo.roles.map(({ role }) => role.name).sort(),
    } : null,
    requestType: request.requestType,
    serviceDesk: request.serviceDesk,
  };
  const evidenceHash = reasons.length === 0 && approval && selected && followUpPolicy ? createHash('sha256').update(JSON.stringify({
    request: requestSnapshot, approval, workflowId, activeId: active[0].id, activeVersion: active[0].version, activeUpdatedAt: active[0].updatedAt,
    edges: [decision[0], followUp[0]].map(edge => ({ ...edge,
      allowedRoles: [...edge.allowedRoles].sort(), allowedExecutiveRoles: [...edge.allowedExecutiveRoles].sort(),
    })),
    policy: { ...selected, allowedRoles: [...selected.allowedRoles].sort(),
      allowedExecutiveRoles: [...selected.allowedExecutiveRoles].sort() },
    followUpPolicy: { ...followUpPolicy, allowedRoles: [...followUpPolicy.allowedRoles].sort(),
      allowedExecutiveRoles: [...followUpPolicy.allowedExecutiveRoles].sort() },
  })).digest('hex') : undefined;
  return {
    reference, eligible: reasons.length === 0, reasons,
    ...(reasons.length === 0 && approval ? { requestId: request.id, departmentId: request.departmentId, requesterId: request.requesterId,
      expectedVersion: request.version, approvalId: approval.id, targetStatus: 'CEO_APPROVED',
      workflowVersion: active[0].version, evidenceHash } : {}),
    applyEnabled: false,
  };
}
