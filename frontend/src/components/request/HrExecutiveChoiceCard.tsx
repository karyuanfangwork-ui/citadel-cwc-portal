import React, { useEffect, useState } from 'react';
import ExecutiveChoice, { type ExecutiveSelection } from './ExecutiveChoice';
import { executiveLabel, hrExecutiveChoiceService, type EligibleExecutive } from '../../services/hrExecutiveChoice.service';
import type { Request } from './useRequestDetail';
import { friendlyMessage } from '../../utils/errorMessages';

interface Props {
  request: Request;
  currentUserId?: string;
  currentUserRoles?: string[];
  onSaved: () => Promise<void>;
}

export default function HrExecutiveChoiceCard({ request, currentUserId, currentUserRoles, onSaved }: Props) {
  const [selection, setSelection] = useState<ExecutiveSelection | null>(() => request.executiveApproverId && request.executiveApproverRole
    ? { executiveApproverId: request.executiveApproverId, executiveApproverRole: request.executiveApproverRole }
    : null);
  const [executives, setExecutives] = useState<EligibleExecutive[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [overrideReason, setOverrideReason] = useState('Requester approved an urgent Group DCEO override so HR can proceed without the requester signing in and opening the ticket.');
  const [requesterApprovalConfirmed, setRequesterApprovalConfirmed] = useState(false);
  const preRouting = ['SUBMITTED', 'IN_REVIEW'].includes(request.status)
    && !request.approvals?.some(approval => ['CEO', 'GROUP_DCEO'].includes(approval.approverType));
  const canChoose = preRouting && !request.executiveApproverId && currentUserId === request.requesterId;
  const canAdminOverride = preRouting && currentUserRoles?.includes('ADMIN') && currentUserId !== request.requesterId;

  useEffect(() => {
    setSelection(request.executiveApproverId && request.executiveApproverRole
      ? { executiveApproverId: request.executiveApproverId, executiveApproverRole: request.executiveApproverRole }
      : null);
  }, [request.executiveApproverId, request.executiveApproverRole, request.version]);

  useEffect(() => {
    if (!request.executiveApproverId) return;
    let active = true;
    hrExecutiveChoiceService.list().then(users => { if (active) setExecutives(users); }).catch(() => {});
    return () => { active = false; };
  }, [request.executiveApproverId]);

  const save = async () => {
    if (!selection) { setError('Select an executive approver.'); return; }
    setSaving(true);
    setError('');
    try {
      await hrExecutiveChoiceService.save(request.id, { ...selection, version: request.version });
      await onSaved();
    } catch (err) {
      setError(friendlyMessage(err, 'Could not save the executive choice. Refresh the request and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const saveAdminOverride = async () => {
    if (!selection || selection.executiveApproverRole !== 'GROUP_DCEO') {
      setError('Select an eligible Group DCEO.');
      return;
    }
    if (overrideReason.trim().length < 20) {
      setError('Enter an audit reason of at least 20 characters.');
      return;
    }
    if (!requesterApprovalConfirmed) {
      setError('Confirm that the requester approved this override.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hrExecutiveChoiceService.adminOverride(request.id, {
        executiveApproverId: selection.executiveApproverId,
        version: request.version,
        reason: overrideReason.trim(),
        requesterApprovalConfirmed: true,
      });
      await onSaved();
    } catch (err) {
      setError(friendlyMessage(err, 'Could not record the admin override. Refresh the request and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const selectedPerson = executives.find(u => u.id === request.executiveApproverId && u.executiveApproverRole === request.executiveApproverRole);
  const savedName = request.executiveApprover && `${request.executiveApprover.firstName} ${request.executiveApprover.lastName}`;
  return <section aria-label="Executive approval choice" className="mb-6 p-5 bg-white rounded-xl border border-cwc-border space-y-3">
    <h2 className="font-bold text-lg">Executive approval</h2>
    {canChoose ? (
      <>
        <p className="text-sm text-text-secondary">Choose one executive before HR can route this request. After saving, a correction requires an administrator override before routing.</p>
        <ExecutiveChoice value={selection} onChange={setSelection} disabled={saving} excludeUserId={currentUserId} />
        <button type="button" onClick={save} disabled={saving || !selection} className="px-4 py-2 bg-brand-700 text-white rounded-cwc-md disabled:opacity-50">{saving ? 'Saving…' : 'Save executive choice'}</button>
      </>
    ) : canAdminOverride ? (
      <div className="space-y-3">
        {request.executiveApproverId && <p>Current selection: <strong>{selectedPerson ? executiveLabel(selectedPerson) : `${savedName || 'Executive'} (${request.executiveApproverRole === 'CEO' ? 'CEO' : 'Group Deputy CEO'})`}</strong></p>}
        <p className="text-sm text-text-secondary">Use only with requester approval. This records an administrator override; it does not route or assign the request.</p>
        <ExecutiveChoice value={selection} onChange={setSelection} disabled={saving} excludeUserId={request.requesterId} allowedRole="GROUP_DCEO" />
        <label htmlFor="hr-executive-override-reason" className="block text-sm font-semibold">Audit reason</label>
        <textarea id="hr-executive-override-reason" aria-label="Override reason" value={overrideReason} onChange={event => setOverrideReason(event.target.value)} disabled={saving} rows={3} maxLength={500} className="w-full px-3 py-2 border border-cwc-border rounded-cwc-md" />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={requesterApprovalConfirmed} onChange={event => setRequesterApprovalConfirmed(event.target.checked)} disabled={saving} />
          <span>I confirm the requester approved this Group DCEO override.</span>
        </label>
        <button type="button" onClick={saveAdminOverride} disabled={saving || !selection || selection.executiveApproverRole !== 'GROUP_DCEO' || overrideReason.trim().length < 20 || !requesterApprovalConfirmed || (selection.executiveApproverId === request.executiveApproverId && request.executiveApproverRole === 'GROUP_DCEO')} className="px-4 py-2 bg-brand-700 text-white rounded-cwc-md disabled:opacity-50">
          {saving ? 'Recording…' : 'Record approved Group DCEO override'}
        </button>
      </div>
    ) : request.executiveApproverId ? (
      <p>Selected executive: <strong>{selectedPerson ? executiveLabel(selectedPerson) : `${savedName || 'Executive'} (${request.executiveApproverRole === 'CEO' ? 'CEO' : 'Group Deputy CEO'})`}</strong></p>
    ) : (
      <p className="text-sm text-amber-700">Waiting for requester to select an executive.</p>
    )}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </section>;
}
