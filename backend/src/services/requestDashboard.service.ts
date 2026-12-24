import type { Prisma } from '@prisma/client';
import { CLOSED_STATUSES } from '../constants/requestStatuses';
import { AppError } from '../middleware/error.middleware';
import { buildRequestListScope } from '../security/request-list-scope';
import type { PolicyPrincipal } from '../security/policy.types';
import prisma from '../utils/prisma';
import { canActorTransition } from './transitionPolicy.service';

type Where = Prisma.RequestWhereInput;
const buckets = ['open', 'needs-action', 'completed', 'all'] as const;
type Bucket = typeof buckets[number];

export function parseRequestBucket(query: Record<string, unknown>, userId: string): Bucket | undefined {
  if (query.bucket === undefined) return undefined;
  if (!buckets.some(value => value === query.bucket)
    || (query.view !== undefined && query.view !== 'created')
    || (query.requesterId !== undefined && query.requesterId !== userId)
    || query.status !== undefined || query.excludedStatuses !== undefined || query.participantId !== undefined) {
    throw new AppError('Invalid personal request bucket or conflicting filters', 400);
  }
  return query.bucket as Bucket;
}

// Keep reporting constants intact. Payment and LOA acceptance still have a
// closing step. COMPLETED is final in recruitment but precedes travel closure.
const successes = ['RESOLVED', 'REIMBURSEMENT_CLOSED', 'TICKET_CLOSED_FIN',
  'CHARGEBACK_COMPLETED', 'ONBOARDING_COMPLETED', 'OFFBOARDING_COMPLETED'];
const intermediates = ['LOA_ACCEPTED', 'PAYMENT_COMPLETED', 'PAYMENT_CONFIRMED_FIN', 'COMPLETED'];
const legacyTerminal = [...CLOSED_STATUSES.filter(status => !intermediates.includes(status)),
  'CEO_REJECTED_IT', 'VP_REJECTED_IT'];

// Like request detail, prefer the matching compiled step's explicit final
// flag. Fetch only exceptions to the fallback, never the user's request rows.
async function terminalWhere(tenantId: string): Promise<Where> {
  const steps = await prisma.workflowStep.findMany({
    where: {
      workflow: { requestTypes: { some: { tenantId } } },
      OR: [{ isFinal: true, status: { notIn: legacyTerminal } },
        { isFinal: false, status: { in: legacyTerminal } }],
    },
    select: { workflowTypeId: true, status: true, isFinal: true },
  });
  const terminal: Where[] = [];
  const active: Where[] = [];
  for (const { workflowTypeId, status, isFinal } of steps) {
    (isFinal ? terminal : active).push({ status, requestType: { workflowTypeId } });
  }
  return { OR: [{ status: { in: legacyTerminal }, NOT: active }, ...terminal] };
}

// Manager tasks require both requester identity and the same active designer
// targets as the detail controls. Resolve once per hiring workflow, not per row.
async function hiringTasks(principal: PolicyPrincipal, tenantId: string, executiveRole: string | null): Promise<Where[]> {
  if (!principal.roles.includes('HIRING_MANAGER')) return [];
  const type = await prisma.requestType.findFirst({ where: { tenantId, code: 'NEW_HIRING' },
    select: { workflowTypeId: true } });
  if (!type) return [];
  const { workflowTypeId } = type;
  const actor = { userId: principal.userId, roles: principal.roles, executiveRole };
  const tasks: [string, string[], Where][] = [
    ['PENDING_MANAGER_REVIEW', ['MANAGER_APPROVED'], { approvals: { some: {
      approverId: principal.userId, approverType: 'HIRING_MANAGER', status: { in: ['PENDING', 'APPROVED'] },
    } } }],
    ['INTERVIEW_SCHEDULED', ['INTERVIEW_FEEDBACK_PENDING', 'CANDIDATE_REJECTED_INTERVIEW'], {}],
    ['LOA_PENDING_APPROVAL', ['LOA_APPROVED', 'HR_SCREENING'], { letterOfAcceptance: { isNot: null } }],
  ];
  const rows = await prisma.workflowTransition.findMany({
    where: { isActive: true, fromStatus: { in: tasks.map(([status]) => status) },
      OR: [{ tenantId }, { tenantId: null }], AND: { OR: [{ workflowTypeId }, { workflowTypeId: null }] } },
    select: { workflowTypeId: true, fromStatus: true, toStatus: true },
  });
  const eligible: Where[] = [];
  for (const [fromStatus, targets, extra] of tasks) {
    const edges = rows.filter(row => row.fromStatus === fromStatus);
    const scoped = edges.some(edge => edge.workflowTypeId === workflowTypeId);
    if (!targets.every(target => edges.some(edge => edge.toStatus === target
      && (!scoped || edge.workflowTypeId === workflowTypeId)))) continue;
    const decisions = await Promise.all(targets.map(toStatus => canActorTransition({
      actor, tenantId, workflowTypeId, fromStatus, toStatus,
    })));
    if (decisions.every(decision => decision.allowed)) eligible.push({ status: fromStatus, ...extra });
  }
  return eligible;
}

export async function personalRequestFilters(principal: PolicyPrincipal, executiveRole: string | null) {
  const { tenantId, userId } = principal;
  if (!tenantId || !userId) throw new AppError('Tenant-scoped authentication is required', 403);
  const all: Where = { AND: [buildRequestListScope(principal), { tenantId, requesterId: userId }] };
  const [terminal, tasks] = await Promise.all([terminalWhere(tenantId), hiringTasks(principal, tenantId, executiveRole)]);
  const open: Where = { AND: [all, { NOT: terminal }] };
  const completed: Where = { AND: [all, terminal, { status: { in: [...successes, 'COMPLETED'] } }] };
  const needsAction: Where = { AND: [open, { OR: [
    // A generic return without a requester assignment is not proof of ownership.
    { status: 'ACTION_REQUIRED', assignedToId: userId },
    { serviceDesk: { code: 'HR', tenantId }, requestType: { code: 'NEW_HIRING', tenantId }, OR: [
      { status: { in: ['SUBMITTED', 'IN_REVIEW'] }, executiveApproverId: null, executiveApproverRole: null,
        approvals: { none: { approverType: { in: ['CEO', 'GROUP_DCEO'] } } } },
      ...tasks,
    ] },
  ] }] };
  return { all, open, completed, 'needs-action': needsAction };
}

export async function getPersonalRequestSummary(principal: PolicyPrincipal, executiveRole: string | null) {
  const filters = await personalRequestFilters(principal, executiveRole);
  const asOf = new Date().toISOString();
  const [open, needsAction, completed] = await prisma.$transaction([
    prisma.request.count({ where: filters.open }),
    prisma.request.count({ where: filters['needs-action'] }),
    prisma.request.count({ where: filters.completed }),
  ], { isolationLevel: 'RepeatableRead' });
  return { open, needsAction, completed, asOf };
}
