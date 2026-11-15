import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import prisma from '../utils/prisma';
import { previewHistoricalHrCeo } from '../services/historicalHrCeoPreview.service';
import { z } from 'zod';
import { authorizeHistoricalHrCeo, executeHistoricalHrCeo } from '../services/historicalHrCeoMaintenance.service';

const base = { expectedVersion: z.literal(2), approvalId: z.string().uuid() };
export const historicalHrCeoAuthorizationSchema = z.object({ body: z.object({
  ...base, executorId: z.string().uuid(), reason: z.string().trim().min(20).max(500),
}).strict() });
export const historicalHrCeoExecutionSchema = z.object({ body: z.object({
  ...base, authorizationId: z.string().uuid(),
}).strict() });

function maintenanceActor(req: Request) {
  const actor = (req as AuthRequest).user;
  if (!actor?.id || !actor.tenantId || !actor.roles?.includes('ADMIN')) throw new AppError('Tenant administrator required', 403);
  const reference = req.params.reference;
  if (typeof reference !== 'string' || !['HR-00007', 'HR-00008'].includes(reference)) throw new AppError('Historical reference not found', 404);
  return { actor: { id: actor.id, tenantId: actor.tenantId as string }, reference };
}

/** Read-only preview never mutates or authorizes a recovery. */
export const previewHistoricalHrCeoRequest = asyncHandler(async (req: Request, res: Response) => {
  const { actor, reference } = maintenanceActor(req);
  const report = await previewHistoricalHrCeo(prisma, actor.tenantId, reference);
  res.json({ status: 'success', data: report });
});

export const authorizeHistoricalHrCeoRequest = asyncHandler(async (req: Request, res: Response) => {
  const { actor, reference } = maintenanceActor(req);
  const parsed = historicalHrCeoAuthorizationSchema.safeParse({ body: req.body });
  if (!parsed.success) throw new AppError('Invalid historical authorization payload', 400);
  const data = await authorizeHistoricalHrCeo(prisma, {
    ...parsed.data.body, reference, actorId: actor.id, tenantId: actor.tenantId,
  });
  res.status(201).json({ status: 'success', data });
});

export const executeHistoricalHrCeoRequest = asyncHandler(async (req: Request, res: Response) => {
  const { actor, reference } = maintenanceActor(req);
  const parsed = historicalHrCeoExecutionSchema.safeParse({ body: req.body });
  if (!parsed.success) throw new AppError('Invalid historical execution payload', 400);
  const data = await executeHistoricalHrCeo(prisma, {
    ...parsed.data.body, reference, actorId: actor.id, tenantId: actor.tenantId,
  });
  res.json({ status: 'success', data });
});
