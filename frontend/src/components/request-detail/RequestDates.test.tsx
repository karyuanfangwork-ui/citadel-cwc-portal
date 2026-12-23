import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ApprovalChain from './ApprovalChain';
import ActivityFeed from './ActivityFeed';

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({}) }));
const createdAt = new Date(2026, 11, 22, 13, 33).toISOString();

it('shows the local request timestamp on activity', () => {
  render(<ActivityFeed requestId="r" onSubmitComment={vi.fn()} canPostInternal={false}
    activities={[{ id: 'a', activityType: 'COMMENT', message: 'Hello', authorName: 'Test User', authorRole: null,
      isSystemGenerated: false, isInternal: false, createdAt }]} />);
  expect(screen.getByText('22 Dec 2026, 1:33 PM')).toHaveAttribute('datetime', createdAt);
});

it('shows the same local timestamp when inspecting an approval decision', () => {
  render(<ApprovalChain approvals={[{ id: 'a', approverId: 'u', approverType: 'CEO', status: 'APPROVED',
    comments: null, createdAt, updatedAt: createdAt, entity: null,
    approver: { id: 'u', firstName: 'Test', lastName: 'User', email: 'test@example.org' } }]} />);
  fireEvent.click(screen.getByRole('button', { name: /Test User/ }));
  expect(screen.getByText('22 Dec 2026, 1:33 PM')).toHaveAttribute('datetime', createdAt);
});
