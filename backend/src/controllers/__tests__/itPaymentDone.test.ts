import { Request, Response } from 'express';
import { markPaymentDone } from '../it-workflow.controller';
import prisma from '../../utils/prisma';
import { transitionRequest } from '../../services/requestTransition.service';
import { reassignToTeam } from '../../services/reassign.service';
import { notify } from '../../services/notification.service';
import { hasRole } from '../../middleware/auth.middleware';
import { auditLog } from '../../utils/audit';

jest.mock('../../utils/prisma', () => ({
  __esModule: true,
  default: { request: { findUnique: jest.fn() } },
}));
jest.mock('../../services/requestTransition.service', () => ({ transitionRequest: jest.fn() }));
jest.mock('../../services/reassign.service', () => ({ reassignToTeam: jest.fn() }));
jest.mock('../../services/notification.service', () => ({ notify: jest.fn() }));
jest.mock('../../middleware/auth.middleware', () => ({ hasRole: jest.fn() }));
jest.mock('../../utils/audit', () => ({ auditLog: jest.fn() }));
jest.mock('../../services/attachmentAccess.service', () => ({ registerUpload: jest.fn() }));
jest.mock('../../utils/resolve', () => ({ resolveRequestId: jest.fn() }));
jest.mock('../../security/resource-scope.service', () => ({ principalFromAuth: jest.fn() }));

const requestRow = (workflowCode: string) => ({
  id: '00000000-0000-4000-8000-000000000001',
  referenceNumber: 'IT-00028',
  status: 'PAYMENT_PROCESSING_IT',
  assignedToId: 'finance-agent',
  requesterId: 'requester',
  customFields: { original: true },
  requestType: { workflow: { code: workflowCode } },
});

const makeHttp = () => {
  const req = {
    params: { id: '00000000-0000-4000-8000-000000000001' },
    body: { paymentReference: 'PAY-123', amount: 5200, paymentDate: '2026-11-27' },
    user: { id: 'finance-agent', firstName: 'Finance', roles: ['AGENT'] },
  } as unknown as Request;
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  } as unknown as Response;
  return { req, res };
};

beforeEach(() => {
  jest.clearAllMocks();
  (hasRole as jest.Mock).mockReturnValue(false);
  (transitionRequest as jest.Mock).mockResolvedValue({ success: true });
  (reassignToTeam as jest.Mock).mockResolvedValue(undefined);
  (notify as jest.Mock).mockResolvedValue(undefined);
  (auditLog as jest.Mock).mockResolvedValue(undefined);
});

test('hardware payment advances directly to procurement with payment details in one transition', async () => {
  (prisma.request.findUnique as jest.Mock).mockResolvedValue(requestRow('IT_HARDWARE_PROCUREMENT'));
  const { req, res } = makeHttp();

  await markPaymentDone(req, res);

  expect(transitionRequest).toHaveBeenCalledTimes(1);
  expect(transitionRequest).toHaveBeenCalledWith(req.params.id, 'PROCUREMENT_IN_PROGRESS', expect.objectContaining({
    source: 'it-workflow/payment-done',
    requestPatch: { customFields: { original: true, payment: expect.objectContaining({ paymentReference: 'PAY-123', amount: 5200, paymentDate: '2026-11-27' }) } },
  }));
  expect(reassignToTeam).toHaveBeenCalledWith(req.params.id, 'IT-00028', 'IT');
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
});

test('software payment retains its two-step delivery route', async () => {
  (prisma.request.findUnique as jest.Mock).mockResolvedValue(requestRow('IT_PROCUREMENT'));
  const { req } = makeHttp();

  await markPaymentDone(req, makeHttp().res);

  expect((transitionRequest as jest.Mock).mock.calls.map((call) => call[1])).toEqual([
    'PAYMENT_DONE_IT', 'PENDING_DELIVERY_IT',
  ]);
});

test('failed hardware transition does not reassign or report payment complete', async () => {
  (prisma.request.findUnique as jest.Mock).mockResolvedValue(requestRow('IT_HARDWARE_PROCUREMENT'));
  (transitionRequest as jest.Mock).mockRejectedValue(new Error('Invalid status transition'));
  const { req, res } = makeHttp();

  await markPaymentDone(req, res);

  expect(transitionRequest).toHaveBeenCalledTimes(1);
  expect(reassignToTeam).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
  expect(res.status).toHaveBeenCalledWith(403);
});
