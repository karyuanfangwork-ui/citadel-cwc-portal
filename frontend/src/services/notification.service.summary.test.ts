import { expect, it, vi } from 'vitest';
import notificationService from './notification.service';
import api from './api';

vi.mock('./api', () => ({ default: { get: vi.fn() } }));

it('cleans old request titles in notification list and replay', async () => {
  const title = 'Help: &lt;p&gt;VPN &lt;a href=&quot;https:';
  vi.mocked(api.get).mockResolvedValue({ data: { data: { notifications: [
    { relatedRequestId: 'r', subject: title, body: title },
  ] } } });
  const expected = { subject: 'Help: VPN', body: 'Help: VPN' };
  expect((await notificationService.getNotifications()).data[0]).toMatchObject(expected);
  expect((await notificationService.replayAfter(null)).notifications[0]).toMatchObject(expected);
});
