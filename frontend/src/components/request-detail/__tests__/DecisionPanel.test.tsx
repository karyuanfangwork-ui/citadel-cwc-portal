import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DecisionPanel from '../DecisionPanel';
import RejectionModal from '../../request/modals/RejectionModal';

vi.mock('focus-trap-react', () => ({ default: ({ children }: React.PropsWithChildren) => children }));

const props = {
  assignedTo: { id: 'agent', firstName: 'IT', lastName: 'Agent' },
  requestId: 'req-1', userRoles: ['AGENT'], userId: 'agent', status: 'SUBMITTED',
  serviceDeskCode: 'IT', agentTeam: 'IT', workflowCode: 'IT_SIMPLE', requiresApproval: false,
  onActionComplete: vi.fn(),
  availableTransitions: ['IN_REVIEW', 'CANCELLED', 'REJECTED'].map((toStatus, i) => ({
    id: `edge-${i}`, fromStatus: 'SUBMITTED', toStatus, transitionLabel: ['ADVANCE', 'CANCEL', 'REJECT'][i],
    requiresComment: i !== 0, allowedRoles: [], allowedExecutiveRoles: [],
  })),
};

describe('Request actions', () => {
  it('separates accessible names from instructions and keeps cancellation on its dedicated path', () => {
    const cancel = vi.fn();
    const { container } = render(<DecisionPanel {...props} onCancelRequest={cancel} />);
    expect(screen.getByRole('heading', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start review' })).toHaveClass('bg-blue-700', 'text-white');
    const button = screen.getByRole('button', { name: 'Cancel request' });
    expect(button).toHaveClass('border-gray-500', 'bg-white');
    expect(button).toHaveAccessibleDescription(/no longer needed/i);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(container).not.toHaveTextContent(/CANCELLED|REJECT|ADVANCE/);
    expect(container.querySelector('.animate-ping')).toBeNull();
    fireEvent.click(button);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('confirms rejection with the original target and trimmed comment', async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<DecisionPanel {...props} onWorkflowTransition={submit} />);
    const reject = screen.getByRole('button', { name: 'Reject request' });
    expect(reject).toHaveClass('border-red-600', 'text-red-700', 'bg-white');
    expect(reject).toHaveAccessibleDescription(/comment required/i);
    fireEvent.click(reject);
    const dialog = within(screen.getByRole('dialog', { name: 'Reject request' }));
    expect(submit).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: '  Not supported  ' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Reject request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(submit).toHaveBeenCalledWith('REJECTED', 'Not supported');
  });

  it.each(['cancel', 'reject'] as const)('keeps the %s reason and confirmation distinct from going back', mode => {
    const close = vi.fn();
    const confirm = vi.fn();
    render(<RejectionModal isOpen mode={mode} updatingStatus={false} rejectionComment="  "
      onCommentChange={vi.fn()} onClose={close} onConfirmReject={confirm} />);
    const name = mode === 'cancel' ? 'Cancel request' : 'Reject request';
    expect(screen.getByRole('dialog', { name })).not.toHaveTextContent(/CANCELLED|REJECTED/);
    expect(screen.getByRole('textbox')).toBeRequired();
    expect(screen.getByRole('button', { name })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(close).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
  });
});
