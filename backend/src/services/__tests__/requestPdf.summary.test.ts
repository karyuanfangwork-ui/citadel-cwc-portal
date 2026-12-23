import { generateRequestPdf } from '../requestPdf.service';
import { enqueuePdf } from '../pdfJob.service';
import prisma from '../../utils/prisma';

jest.mock('../../middleware/error.middleware', () => ({ AppError: Error }));
jest.mock('../pdfJob.service', () => ({ enqueuePdf: jest.fn() }));
jest.mock('../../utils/prisma', () => ({ __esModule: true, default: { request: { findFirst: jest.fn() } } }));

it('escapes visible request title once in the PDF heading', async () => {
  (prisma.request.findFirst as jest.Mock).mockResolvedValue({
    referenceNumber: 'IT-00001', status: 'OPEN', priority: 'HIGH',
    summary: 'Help: &lt;p&gt;A &amp;amp; B &lt; 5 &lt;a href=&quot;https:',
  });
  await generateRequestPdf('IT-1');
  expect(enqueuePdf).toHaveBeenCalledWith(expect.stringContaining('<h1>Help: A &amp; B &lt; 5</h1>'), 'requests/', undefined);
});
