import { render, screen } from '@testing-library/react';
import RequestFormFields from '../RequestFormFields';

vi.mock('@/src/components/request-detail/CustomFieldsPanel', () => ({
  default: () => null,
}));

vi.mock('@/src/components/request-detail/AssignAgentModal', () => ({
  default: () => null,
}));

const request = {
  id: 'request-1',
  summary: 'Purchase: Miscellaneous',
  description: 'Purchase requisition details',
  status: 'IN_PROGRESS',
  createdAt: '2026-08-17T14:31:00.000Z',
  updatedAt: '2026-08-17T14:31:00.000Z',
  serviceDesk: { code: 'FINANCE', name: 'Group Finance' },
  requestType: { name: 'Purchase Requisition' },
  requester: {
    id: 'user-1',
    firstName: 'Girlina',
    lastName: 'Liong',
    email: 'girlina@example.com',
  },
};

describe('RequestFormFields', () => {
  it('shows a consistent local timestamp and keeps safe mailbox links in IT descriptions', () => {
    const createdAt = new Date(2026, 11, 22, 13, 33).toISOString();
    render(<RequestFormFields activities={[]} request={{ ...request, createdAt, serviceDesk: { code: 'IT' },
      description: '<p><a href="mailto:test@example.org" onclick="alert(1)">Mailbox</a></p>' }} />);
    expect(screen.getByText('22 Dec 2026, 1:33 PM')).toHaveAttribute('dateTime', createdAt);
    const link = screen.getByRole('link', { name: 'Mailbox' });
    expect(link).toHaveAttribute('href', 'mailto:test@example.org');
    expect(link).not.toHaveAttribute('onclick');
  });

  it('renders Description with the same card treatment as request metadata', () => {
    render(
      <RequestFormFields
        request={request}
        activities={[]}
      />,
    );

    const descriptionLabel = screen.getByText('Description');
    const descriptionCard = descriptionLabel.parentElement;
    const metadataCard = screen.getByText('Status').closest('div.grid');

    expect(descriptionCard).toHaveClass(
      'bg-white',
      'border-gray-100',
      'rounded-xl',
      'shadow-sm',
    );
    expect(descriptionCard).toHaveClass('p-5');
    expect(metadataCard).toHaveClass(
      'bg-white',
      'border-gray-100',
      'rounded-xl',
      'shadow-sm',
    );
  });
});
