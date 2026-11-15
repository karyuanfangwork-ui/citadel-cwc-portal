import { previewHistoricalHrCeoRequest } from '../controllers/historicalHrCeoPreview.controller';
import { previewHistoricalHrCeo } from '../services/historicalHrCeoPreview.service';

jest.mock('../services/historicalHrCeoPreview.service', () => ({ previewHistoricalHrCeo: jest.fn() }));
const preview = previewHistoricalHrCeo as jest.Mock;
const response = () => ({ json: jest.fn() });
test('rejects non-admin, missing tenant, and invalid reference without database access', async () => {
  for (const user of [{ id: 'u', tenantId: 't', roles: ['AGENT'] }, { id: 'u', roles: ['ADMIN'] }]) {
    const next = jest.fn();
    await previewHistoricalHrCeoRequest({ user, params: { reference: 'HR-00007' } } as any, response() as any, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  }
  const next = jest.fn();
  await previewHistoricalHrCeoRequest({ user: { id: 'u', tenantId: 't', roles: ['ADMIN'] }, params: { reference: 'HR-00009' } } as any, response() as any, next);
  expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  expect(preview).not.toHaveBeenCalled();
});
test('admin preview is tenant-scoped and never accepts a caller-selected tenant', async () => {
  preview.mockResolvedValue({ reference: 'HR-00008', eligible: false, applyEnabled: false });
  const res = response(); const next = jest.fn();
  await previewHistoricalHrCeoRequest({ user: { id: 'u', tenantId: 't', roles: ['ADMIN'] }, params: { reference: 'HR-00008' }, query: { tenantId: 'other' } } as any, res as any, next);
  expect(next).not.toHaveBeenCalled();
  expect(preview).toHaveBeenCalledWith(expect.anything(), 't', 'HR-00008');
  expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { reference: 'HR-00008', eligible: false, applyEnabled: false } });
});
