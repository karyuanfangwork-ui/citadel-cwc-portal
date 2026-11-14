import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import prisma from '../utils/prisma';
import { AppError, asyncHandler } from '../middleware/error.middleware';
import { AuthRequest } from '../middleware/auth.middleware';
import { resolveRequestId } from '../utils/resolve';
import { PlatformAuditChainService } from '../services/platformAuditChain.service';

export const hrExecutiveChoiceSchema = z.object({
  body: z.object({
    executiveApproverId: z.string().uuid(),
    executiveApproverRole: z.enum(['CEO', 'GROUP_DCEO']),
    version: z.number().int().positive(),
  }).strict(),
});

export const hrExecutiveApproverOverrideSchema = z.object({
  body: z.object({
    executiveApproverId: z.string().uuid(),
    version: z.number().int().positive(),
    reason: z.string().trim().min(20).max(500),
    requesterApprovalConfirmed: z.literal(true),
  }).strict(),
});

/** Only the requester may set an HR recruitment choice before an executive route. */
export const putHrExecutiveApproverChoice = asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
  const actor = (req as AuthRequest).user;
  if (!actor?.id || !actor.tenantId) throw new AppError('Tenant-scoped authentication is required', 403);
  const tenantId = actor.tenantId;
  const parsed = hrExecutiveChoiceSchema.safeParse({ body: req.body });
  if (!parsed.success) throw new AppError('Invalid executive approver choice or version', 400);
  const { executiveApproverId, executiveApproverRole, version } = parsed.data.body;
  const id = await resolveRequestId(String(req.params.id));
  if (!id) throw new AppError('Request not found', 404);

  const updated = await prisma.$transaction(async tx => {
    const request = await tx.request.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: {
        id: true, tenantId: true, requesterId: true, status: true, version: true,
        executiveApproverId: true, executiveApproverRole: true,
        requestType: { select: { code: true } },
      },
    });
    if (!request) throw new AppError('Request not found', 404);
    if (request.requesterId !== actor.id) throw new AppError('Only the requester may choose the executive approver', 403);
    if (request.requestType?.code !== 'NEW_HIRING') throw new AppError('Executive choice is only available for new hiring requests', 422);
    if (request.version !== version) throw new AppError('Request changed; refresh and try again', 409);
    if (!['SUBMITTED', 'IN_REVIEW'].includes(request.status)) throw new AppError('The executive approval has already been routed', 409);
    if (executiveApproverId === actor.id) throw new AppError('Requester cannot approve their own request', 422);
    if (request.executiveApproverId || request.executiveApproverRole) {
      throw new AppError('Executive approver choice is already saved', 409);
    }
    if (await tx.requestApproval.count({ where: { requestId: id, approverType: { in: ['CEO', 'GROUP_DCEO'] } } })) {
      throw new AppError('An executive approval already exists', 409);
    }
    const selected = await tx.user.findFirst({
      where: {
        id: executiveApproverId,
        tenantId,
        isActive: true,
        roles: { some: { role: { name: executiveApproverRole } } },
      },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!selected) throw new AppError('Selected executive is inactive, outside your tenant, or lacks that role', 422);

    // The workflow command also CAS-updates version on this row. A concurrent route
    // cannot commit with the old version after this update, or vice versa.
    const result = await tx.request.updateMany({
      where: {
        id, tenantId, version, status: request.status,
        executiveApproverId: null, executiveApproverRole: null, deletedAt: null,
      },
      data: { executiveApproverId, executiveApproverRole, version: { increment: 1 } },
    });
    if (result.count !== 1) throw new AppError('Request changed; refresh and try again', 409);
    await tx.requestActivity.create({
      data: {
        requestId: id,
        authorId: actor.id,
        authorName: `${actor.firstName} ${actor.lastName}`.trim(),
        authorRole: 'REQUESTER',
        activityType: 'SYSTEM',
        message: `Requester selected ${selected.firstName} ${selected.lastName} (${executiveApproverRole}) for executive approval`,
        metadata: { executiveApproverId, executiveApproverRole },
      },
    });
    return tx.request.findUnique({
      where: { id },
      select: {
        id: true, referenceNumber: true, status: true, version: true,
        executiveApproverId: true, executiveApproverRole: true,
        executiveApprover: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  });
  res.json({ status: 'success', data: { request: updated } });
});

/** Admin-only, audited Group DCEO override for a pre-routing new-hiring request. */
export const overrideHrExecutiveApproverChoice = asyncHandler(async (req: Request, res: Response) => {
  const actor = (req as AuthRequest).user;
  if (!actor?.id || !actor.tenantId) throw new AppError('Tenant-scoped authentication is required', 403);
  const tenantId = actor.tenantId;
  if (!actor.roles?.includes('ADMIN')) throw new AppError('Only administrators may override the executive choice', 403);
  const parsed = hrExecutiveApproverOverrideSchema.safeParse({ body: req.body });
  if (!parsed.success) throw new AppError('A requester approval confirmation and a reason of 20–500 characters are required', 400);
  const { executiveApproverId, version, reason, requesterApprovalConfirmed } = parsed.data.body;
  const id = await resolveRequestId(String(req.params.id));
  if (!id) throw new AppError('Request not found', 404);

  const updated = await prisma.$transaction(async tx => {
    const request = await tx.request.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: {
        id: true, tenantId: true, requesterId: true, status: true, version: true,
        executiveApproverId: true, executiveApproverRole: true,
        requestType: { select: { code: true } },
      },
    });
    if (!request) throw new AppError('Request not found', 404);
    if (request.requestType?.code !== 'NEW_HIRING') throw new AppError('Executive choice override is only available for new-hiring requests', 422);
    if (request.version !== version) throw new AppError('Request changed; refresh and try again', 409);
    if (!['SUBMITTED', 'IN_REVIEW'].includes(request.status)) throw new AppError('The executive approval has already been routed', 409);
    if (executiveApproverId === request.requesterId) throw new AppError('Requester cannot approve their own request', 422);
    if (request.executiveApproverId === executiveApproverId && request.executiveApproverRole === 'GROUP_DCEO') {
      throw new AppError('That Group DCEO is already selected; no change was made', 409);
    }
    if (await tx.requestApproval.count({ where: { requestId: id, approverType: { in: ['CEO', 'GROUP_DCEO'] } } })) {
      throw new AppError('An executive approval already exists; no override was made', 409);
    }
    const selected = await tx.user.findFirst({
      where: {
        id: executiveApproverId,
        tenantId,
        isActive: true,
        roles: { some: { role: { name: 'GROUP_DCEO' } } },
      },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!selected) throw new AppError('Selected Group DCEO is inactive, outside your tenant, or lacks the required role', 422);

    const oldValues = {
      executiveApproverId: request.executiveApproverId,
      executiveApproverRole: request.executiveApproverRole,
    };
    const newValues = {
      executiveApproverId,
      executiveApproverRole: 'GROUP_DCEO',
      overrideReason: reason,
      requesterApprovalConfirmed,
    };
    const result = await tx.request.updateMany({
      where: {
        id, tenantId, version, status: request.status,
        executiveApproverId: request.executiveApproverId,
        executiveApproverRole: request.executiveApproverRole,
        deletedAt: null,
      },
      data: {
        executiveApproverId,
        executiveApproverRole: 'GROUP_DCEO',
        version: { increment: 1 },
      },
    });
    if (result.count !== 1) throw new AppError('Request changed; refresh and try again', 409);

    await tx.requestActivity.create({
      data: {
        requestId: id,
        authorId: actor.id,
        authorName: `${actor.firstName} ${actor.lastName}`.trim(),
        authorRole: 'ADMIN_OVERRIDE',
        activityType: 'SYSTEM',
        message: `Administrator override recorded Group DCEO ${selected.firstName} ${selected.lastName}. Reason: ${reason}`,
        metadata: {
          source: 'ADMIN_OVERRIDE',
          executiveApproverId,
          executiveApproverRole: 'GROUP_DCEO',
          overrideReason: reason,
          requesterApprovalConfirmed,
        },
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId,
        userId: actor.id,
        userEmail: actor.email ?? null,
        action: 'HR_EXECUTIVE_APPROVER_OVERRIDE',
        resourceType: 'request',
        resourceId: id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? undefined,
        oldValues,
        newValues,
      },
    });
    await PlatformAuditChainService.appendEvent({
      tenantId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'HR_EXECUTIVE_APPROVER_OVERRIDE',
      resourceType: 'request',
      resourceId: id,
      oldValues,
      newValues,
      metadata: { overrideReason: reason, requesterApprovalConfirmed },
    }, tx);

    return tx.request.findUnique({
      where: { id },
      select: {
        id: true, referenceNumber: true, status: true, version: true,
        executiveApproverId: true, executiveApproverRole: true,
        executiveApprover: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  });
  res.json({ status: 'success', data: { request: updated } });
});
