// frontend/src/components/request-detail/DecisionPanel.tsx
// Config-driven workflow action panel — renders contextual actions from WORKFLOW_MODAL_CONFIG
// and page-level modal flags from useRequestDetail.

import React, { useState, useCallback } from 'react';
import CeoDecisionModal from './CeoDecisionModal';
import ScheduleInterviewModal from './ScheduleInterviewModal';
import PendingInvoiceModal from './PendingInvoiceModal';
import CfoDecisionModal from './CfoDecisionModal';
import CfoDecisionFinModal from './CfoDecisionFinModal';
import {
  filterActionsByDesignerTargets,
  getWorkflowActions,
  transitionCopy,
  WorkflowActionType,
} from '../../utils/workflowActions';
import { WORKFLOW_MODAL_CONFIG, hasWorkflowModalConfig, hrRouteConfig } from '../../utils/workflowModalConfig';
import WorkflowActionModal from './WorkflowActionModal';
import GenericTransitionModal from './GenericTransitionModal';
import type { AvailableTransition } from '../../services/request.service';


/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface DecisionPanelProps {
  requestId: string;
  status: string;
  userRoles: string[];
  userId: string;
  userName?: string;
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
  assignedTeam?: string | null;
  approvals?: { id: string; approverId: string; approverType: string; status: string }[];
  requestTypeName?: string;
  requestTypeCode?: string;
  workflowCode?: string;
  serviceDeskCode: string;
  serviceDeskName?: string;
  referenceNumber?: string;
  priority?: string;
  requesterName?: string;
  createdAt?: string;
  slaDueAt?: string | null;
  requesterId?: string;
  executiveApproverId?: string | null;
  executiveApproverRole?: 'CEO' | 'GROUP_DCEO' | null;
  requiresApproval?: boolean;
  agentTeam?: string;
  hasResumes?: boolean;
  allCandidatesComplete?: boolean;
  screeningCompleted?: boolean;
  hasLOA?: boolean;
  hasSignedLOA?: boolean;
  selectedCandidateId?: string;
  selectedCandidateIds?: string[];
  candidateNames?: string[];
  attachments?: { id: string; fileName: string; storageUrl: string; mimeType: string; createdAt: string }[];
  /** Called after any workflow action completes successfully */
  onActionComplete: () => void;
  /** Direct-action callbacks for non-modal actions (assign, resolve, etc.) */
  onAssign?: () => void;
  onResolveRequest?: () => void;
  onCancelRequest?: () => void;
  availableTransitions?: AvailableTransition[] | null;
  onWorkflowTransition?: (toStatus: string, comment?: string) => Promise<void>;
  onRouteToManager?: () => void;
  onManagerDecision?: () => void;
  onLOAApproval?: () => void;
  onIssueLOA?: () => void;
  onMarkLOAAccepted?: () => void;
  onInterviewFeedback?: () => void;
  onAdvanceOnboardingPhase?: () => void;
  onCompleteOnboarding?: () => void;
  onAdvanceOffboardingPhase?: () => void;
  onCompleteOffboarding?: () => void;
  /** When false, the ADVANCE_OFFBOARDING_PHASE action is disabled (pre-conditions not met) */
  offboardingPreConditionsMet?: boolean;
  /** Opens the proper Upload Resume modal (with file picker, candidate name, doc type) */
  onUploadResume?: () => void;
}

/* ------------------------------------------------------------------ */
/*  Action icon mapping                                                */
/* ------------------------------------------------------------------ */

const ACTION_ICONS: Record<string, string> = {
  // IT
  ACKNOWLEDGE_IT: 'task_alt',
  START_PROCUREMENT: 'shopping_cart',
  MARK_HARDWARE_ORDERED: 'local_shipping',
  MARK_HARDWARE_RECEIVED: 'inventory_2',
  MARK_SOFTWARE_PROVISIONED: 'computer',
  MARK_FULFILLED: 'check_circle',
  ASSIGN: 'person_add',
  CEO_DECISION_IT: 'gavel',
  CEO_DECISION_HR: 'gavel',
  CTO_DECISION: 'engineering',
  ROUTE_TO_CFO: 'route',
  CFO_DECISION: 'gavel',
  PAYMENT_DONE: 'payments',
  COMPLETE_DELIVERY: 'local_shipping',
  START_IT_REVIEW: 'rate_review',
  MARK_IN_PROGRESS: 'play_circle',
  RESOLVE_IT: 'task_alt',
  // HR
  ROUTE_TO_CEO_HR: 'route',
  ROUTE_TO_GROUP_DCEO_HR: 'route',
  GROUP_DCEO_DECISION_HR: 'gavel',
  MARK_JOB_POSTED: 'campaign',
  UPLOAD_RESUME: 'upload_file',
  MANAGER_DECISION: 'gavel',
  SCHEDULE_INTERVIEW: 'calendar_add_on',
  SUBMIT_INTERVIEW_FEEDBACK: 'rate_review',
  UPDATE_SCREENING: 'fact_check',
  ROUTE_LOA_FOR_APPROVAL: 'send',
  UPLOAD_LOA: 'upload_file',
  UPLOAD_SIGNED_LOA: 'upload_file',
  ISSUE_LOA: 'description',
  LOA_APPROVAL: 'gavel',
  ROUTE_TO_MANAGER: 'route',
  MARK_LOA_ACCEPTED: 'check_circle',
  // Onboarding / Offboarding
  ADVANCE_ONBOARDING_PHASE: 'fast_forward',
  COMPLETE_ONBOARDING: 'check_circle',
  ADVANCE_OFFBOARDING_PHASE: 'fast_forward',
  COMPLETE_OFFBOARDING: 'check_circle',
  SUBMIT_FOR_APPROVAL: 'send',
  RESUBMIT_REQUEST: 'replay',
  // Finance
  FIN_ACKNOWLEDGE: 'task_alt',
  SET_FINALIZED_AMOUNT: 'calculate',
  ROUTE_TO_CFO_FIN: 'route',
  ROUTE_TO_CFO_BP: 'send',
  CFO_DECISION_FIN: 'gavel',
  REASSIGN_GROUP_DCEO_APPROVER_FIN: 'manage_accounts',

  GROUP_DCEO_DECISION_FIN: 'gavel',
  MARK_PAYMENT_COMPLETE_FIN: 'payments',
  CLOSE_TICKET_FIN: 'task_alt',
  CLOSE_BUDGET_PROPOSAL: 'task_alt',
  // ESM Travel
  SUBMIT_FOR_CEO_ESM: 'send',
  REASSIGN_CEO_APPROVER_ESM: 'manage_accounts',
  CEO_DECISION_ESM: 'gavel',
  GROUP_DCEO_DECISION_ESM: 'gavel',
  FIN_ACKNOWLEDGE_ESM: 'task_alt',
  CFO_DECISION_ESM: 'gavel',
  CLOSE_TRAVEL_REQUEST: 'task_alt',
  // Chargeback
  CHARGEBACK_SUBMIT: 'send',
  FROM_ENTITY_APPROVE: 'check_circle',
  FROM_ENTITY_REJECT: 'cancel',
  TO_ENTITY_APPROVE: 'check_circle',
  TO_ENTITY_REJECT: 'cancel',
  CHARGEBACK_MARK_CONFIRMED: 'verified',
  CHARGEBACK_COMPLETE: 'task_alt',
  // Expense
  MANAGER_APPROVE_EXPENSE: 'check_circle',
  MANAGER_REJECT_EXPENSE: 'cancel',
  FINANCE_HEAD_APPROVE_EXPENSE: 'check_circle',
  FINANCE_HEAD_REJECT_EXPENSE: 'cancel',
  MARK_EXPENSE_PAYMENT_COMPLETE: 'payments',
  CANCEL_REQUEST: 'block',
};

/* ------------------------------------------------------------------ */
/*  Direct actions that DON'T use a modal (status-change calls)        */
/* ------------------------------------------------------------------ */

const DIRECT_ACTIONS: Set<WorkflowActionType> = new Set([
  'START_IT_REVIEW',
  'MARK_IN_PROGRESS',
  'CHARGEBACK_SUBMIT',
  'CHARGEBACK_MARK_CONFIRMED',
  'CHARGEBACK_COMPLETE',
  'RESOLVE_IT',
  'ROUTE_TO_MANAGER',
  'MANAGER_DECISION',
  'LOA_APPROVAL',
  'ISSUE_LOA',
  'MARK_LOA_ACCEPTED',
  'ADVANCE_ONBOARDING_PHASE',
  'COMPLETE_ONBOARDING',
  'ADVANCE_OFFBOARDING_PHASE',
  'COMPLETE_OFFBOARDING',
  'SUBMIT_FOR_APPROVAL',
  'RESUBMIT_REQUEST',
  'SUBMIT_INTERVIEW_FEEDBACK',
  'SET_FINALIZED_AMOUNT',
  // UPLOAD_RESUME is handled as a direct action so it opens the proper
  // UploadResumeModal (with file picker, candidate name, doc type) instead
  // of the generic WorkflowActionModal which only has a notes textarea.
  'UPLOAD_RESUME',
  'CANCEL_REQUEST',
]);

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

const DecisionPanel: React.FC<DecisionPanelProps> = ({
  requestId,
  status,
  executiveApproverId,
  executiveApproverRole,
  userRoles,
  userId,
  assignedTo,
  assignedTeam,
  agentTeam,
  approvals = [],
  requestTypeName = '',
  requestTypeCode = '',
  workflowCode = '',
  serviceDeskCode,
  serviceDeskName,
  requiresApproval = true,
  requesterId,
  hasResumes = false,
  allCandidatesComplete,
  screeningCompleted = false,
  hasLOA = false,
  hasSignedLOA = false,
  selectedCandidateId,
  selectedCandidateIds,
  attachments = [],
  onActionComplete,
  // Direct-action callbacks
  onRouteToManager,
  onManagerDecision,
  onLOAApproval,
  onIssueLOA,
  onMarkLOAAccepted,
  onInterviewFeedback,
  onAdvanceOnboardingPhase,
  onCompleteOnboarding,
  onAdvanceOffboardingPhase,
  onCompleteOffboarding,
  onResolveRequest,
  onCancelRequest,
  availableTransitions = null,
  onWorkflowTransition,
  onUploadResume,
  offboardingPreConditionsMet = true,
}) => {
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [activeTransition, setActiveTransition] = useState<AvailableTransition | null>(null);
  const [directLoading, setDirectLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAssigned = !!assignedTo;
  const isDesignatedApprover = approvals.some(
    (a) => a.approverId === userId && a.status === 'PENDING'
  );
  const isRequester = !!(requesterId && userId && requesterId === userId);

  const workflowActions = getWorkflowActions(
    status,
    userRoles,
    isAssigned,
    isDesignatedApprover,
    requestTypeName,
    isRequester,
    serviceDeskCode,
    requiresApproval,
    requestTypeCode,
    hasResumes,
    allCandidatesComplete,
    screeningCompleted,
    hasLOA,
    hasSignedLOA,
    assignedTo?.id ?? '',
    userId,
    agentTeam ?? '',
    assignedTeam ?? '',
    !!(executiveApproverId && executiveApproverRole),
  );

  // The published workflow graph is authoritative for whether a transition
  // exists. Keep the specialized cancellation confirmation flow, but do not
  // offer it when the designer has removed the CANCELLED edge.
  const graphLoaded = availableTransitions !== null;
  const designerTargets = new Set((availableTransitions ?? []).map((transition) => transition.toStatus));
  // Designated approvers and the requester acting as hiring manager are not
  // AGENT/ADMIN users, but still own specific decision actions.
  const isHiringManagerDecisionOwner = isRequester
    && ['PENDING_MANAGER_REVIEW', 'INTERVIEW_SCHEDULED', 'LOA_PENDING_APPROVAL'].includes(status)
    && userRoles.some((role) => role.toUpperCase() === 'HIRING_MANAGER');
  const canManageWorkflow = isDesignatedApprover
    || isHiringManagerDecisionOwner
    || userRoles.some((role) => ['AGENT', 'ADMIN'].includes(role.toUpperCase()));
  const executiveApprovalActions = new Set<WorkflowActionType>([
    'CFO_DECISION',
    'CFO_DECISION_FIN',
    'CFO_DECISION_ESM',
    'CEO_DECISION_IT',
    'CEO_DECISION_HR',
    'CEO_DECISION_FIN',
    'CEO_DECISION_ESM',
    'GROUP_DCEO_DECISION_HR',
    'GROUP_DCEO_DECISION_FIN',
    'GROUP_DCEO_DECISION_ESM',
  ]);
  const designerAwareActions = graphLoaded
    ? filterActionsByDesignerTargets(workflowActions, designerTargets)
    : workflowActions;
  const actions = canManageWorkflow
    ? designerAwareActions.filter((action) => {
      if (requestTypeCode === 'NEW_HIRING' && action.type === 'ROUTE_TO_GROUP_DCEO_HR') return false;
      if (requestTypeCode === 'NEW_HIRING' && graphLoaded && action.type === 'ROUTE_TO_CEO_HR'
        && !designerTargets.has(executiveApproverRole === 'GROUP_DCEO' ? 'PENDING_GROUP_DCEO_APPROVAL' : 'PENDING_CEO_APPROVAL')) return false;
      if (requestTypeCode === 'NEW_HIRING' && graphLoaded && action.type === 'MARK_JOB_POSTED'
        && !designerTargets.has('JOB_POSTED')) return false;
      if (requestTypeCode === 'NEW_HIRING' && (action.type === 'CEO_DECISION_HR' || action.type === 'GROUP_DCEO_DECISION_HR')) {
        if (graphLoaded && !designerTargets.has(action.type === 'CEO_DECISION_HR' ? 'CEO_APPROVED' : 'GROUP_DCEO_APPROVED') &&
            !designerTargets.has(action.type === 'CEO_DECISION_HR' ? 'CEO_REJECTED' : 'GROUP_DCEO_REJECTED')) return false;
        return !isRequester && isDesignatedApprover && executiveApproverId === userId
          && executiveApproverRole === (action.type === 'CEO_DECISION_HR' ? 'CEO' : 'GROUP_DCEO');
      }
      // An executive who submitted the request is the requester, not an
      // independent approver. Never expose an approval action to that user.
      if (isRequester && executiveApprovalActions.has(action.type)) return false;
      return action.type !== 'CANCEL_REQUEST' || !graphLoaded || designerTargets.has('CANCELLED');
    })
    : [];

  const representedTargets = new Set(
    actions.flatMap((action) => {
      if (action.type === 'START_IT_REVIEW') return ['IN_REVIEW'];
      if (action.type === 'MARK_IN_PROGRESS') return ['IN_PROGRESS'];
      if (action.type === 'RESOLVE_IT') return ['RESOLVED'];
      if (action.type === 'CANCEL_REQUEST') return ['CANCELLED'];
      return [];
    }),
  );
  const genericTransitions = canManageWorkflow && workflowCode === 'IT_SIMPLE'
    ? (availableTransitions ?? []).filter((transition) => !representedTargets.has(transition.toStatus))
    : [];
  const isHiringWaitingForChoice = requestTypeCode === 'NEW_HIRING'
    && serviceDeskCode === 'HR'
    && (status === 'SUBMITTED' || status === 'IN_REVIEW')
    && !(executiveApproverId && executiveApproverRole);

  const handleDirectAction = useCallback(
    async (action: WorkflowActionType) => {
      setDirectLoading(true);
      setError(null);
      try {
        // Map direct actions to their callbacks or service calls
        switch (action) {
          case 'ROUTE_TO_MANAGER':
            if (allCandidatesComplete === false) {
              setError('All candidates must have Resume, Certificate, and Transcript uploaded before routing to Manager.');
              setDirectLoading(false);
              return;
            }
            onRouteToManager?.();
            return;
          case 'MANAGER_DECISION':
            onManagerDecision?.();
            return;
          case 'LOA_APPROVAL':
            onLOAApproval?.();
            return;
          case 'ISSUE_LOA':
            onIssueLOA?.();
            return;
          case 'MARK_LOA_ACCEPTED':
            onMarkLOAAccepted?.();
            return;
          case 'SUBMIT_INTERVIEW_FEEDBACK':
            onInterviewFeedback?.();
            return;
          case 'ADVANCE_ONBOARDING_PHASE':
            onAdvanceOnboardingPhase?.();
            return;
          case 'COMPLETE_ONBOARDING':
            onCompleteOnboarding?.();
            return;
          case 'ADVANCE_OFFBOARDING_PHASE':
            onAdvanceOffboardingPhase?.();
            return;
          case 'COMPLETE_OFFBOARDING':
            onCompleteOffboarding?.();
            return;
          case 'RESOLVE_IT':
            onResolveRequest?.();
            return;
          case 'CANCEL_REQUEST':
            onCancelRequest?.();
            return;
          case 'UPLOAD_RESUME':
            onUploadResume?.();
            return;
          default:
            break;
        }

        // Status-change direct actions (no modal, just API call)
        const { requestService } = await import('../../services/request.service');
        const { RequestStatus } = await import('../../../types');

        if (action === 'START_IT_REVIEW') {
          await requestService.updateStatus(requestId, RequestStatus.IN_REVIEW);
        } else if (action === 'MARK_IN_PROGRESS') {
          await requestService.updateStatus(requestId, RequestStatus.IN_PROGRESS);
        } else if (action === 'CHARGEBACK_SUBMIT') {
          const m = await import('../../services/chargeback-workflow.service');
          await m.default.submitChargeback(requestId);
        } else if (action === 'CHARGEBACK_MARK_CONFIRMED') {
          const m = await import('../../services/chargeback-workflow.service');
          await m.default.markConfirmed(requestId);
        } else if (action === 'CHARGEBACK_COMPLETE') {
          const m = await import('../../services/chargeback-workflow.service');
          await m.default.completeChargeback(requestId);
        }

        onActionComplete();
      } catch (err: any) {
        setError(err?.response?.data?.error || 'Action failed. Please try again.');
      } finally {
        setDirectLoading(false);
      }
    },
    [
      requestId,
      onActionComplete,
      onRouteToManager,
      onManagerDecision,
      onLOAApproval,
      onIssueLOA,
      onMarkLOAAccepted,
      onInterviewFeedback,
      onAdvanceOnboardingPhase,
      onCompleteOnboarding,
      onAdvanceOffboardingPhase,
      onCompleteOffboarding,
      onResolveRequest,
      onCancelRequest,
      onUploadResume,
    ]
  );

  const handleActionClick = useCallback(
    (action: WorkflowActionType) => {
      const modalKey = actionToModalKey(action);
      if (DIRECT_ACTIONS.has(action)) {
        handleDirectAction(action);
      } else if (modalKey && hasWorkflowModalConfig(modalKey)) {
        setActiveModal(modalKey);
      } else {
        // Fallback: open with whatever key we have
        // This should not happen after Phase A, but as safety net:
        console.warn(`[DecisionPanel] No config entry for action: ${action}`);
        // Try the modal key anyway — some actions map 1:1
        if (modalKey) setActiveModal(modalKey);
      }
    },
    [handleDirectAction]
  );

  const handleModalSuccess = useCallback(() => {
    setActiveModal(null);
    onActionComplete();
  }, [onActionComplete]);

  if (actions.length === 0 && genericTransitions.length === 0 && !isHiringWaitingForChoice) {
    return null;
  }

  return (
    <div className="space-y-3">
      {isHiringWaitingForChoice && canManageWorkflow && <p role="status" className="text-sm text-amber-700">Waiting for requester to select an executive before HR can route this request.</p>}
      <h3 className="text-sm font-bold text-gray-800">Actions</h3>
      <div className="space-y-2">
        {actions.map((action) => {
          const modalKey = actionToModalKey(action.type);
          const config = modalKey ? WORKFLOW_MODAL_CONFIG[modalKey] : undefined;
          const blocked = action.type === 'ADVANCE_OFFBOARDING_PHASE' && !offboardingPreConditionsMet;
          return (
            <ActionButton
              key={action.type}
              target={action.type}
              icon={config?.icon || ACTION_ICONS[action.type] || 'play_circle'}
              label={config?.title || action.label}
              description={config?.subtitle || action.description}
              hint={blocked ? 'Complete resignation letter & exit interview requirements first' : undefined}
              disabled={directLoading || blocked}
              onClick={() => handleActionClick(action.type)}
            />
          );
        })}
        {genericTransitions.map((transition) => (
          <ActionButton
            key={`workflow-transition-${transition.id}`}
            target={transition.toStatus}
            icon={transition.toStatus === 'REJECTED' ? 'cancel' : 'swap_horiz'}
            {...transitionCopy(transition)}
            hint={transition.requiresComment ? 'Comment required.' : undefined}
            disabled={directLoading}
            onClick={() => setActiveTransition(transition)}
          />
        ))}
      </div>

      {/* Error banner */}
      {error && (
        <div className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg flex items-start gap-2">
          <span className="material-symbols-outlined text-red-500 mt-px" style={{ fontSize: '14px' }}>
            error
          </span>
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="ml-auto text-red-400 hover:text-red-600"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>close</span>
          </button>
        </div>
      )}

      <GenericTransitionModal
        open={!!activeTransition}
        transition={activeTransition}
        onClose={() => setActiveTransition(null)}
        onSubmit={async (comment) => {
          if (!activeTransition || !onWorkflowTransition) return;
          await onWorkflowTransition(activeTransition.toStatus, comment);
          setActiveTransition(null);
          onActionComplete();
        }}
      />

      {/* Dedicated CEO decision modal (handles IT CTO selector + HR approval routing) */}
      {(activeModal === 'CEO_DECISION_IT' || activeModal === 'CEO_DECISION_HR') && serviceDeskName && (
        <CeoDecisionModal
          requestId={requestId}
          serviceDeskCode={serviceDeskCode}
          serviceDeskName={serviceDeskName}
          onSuccess={handleModalSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Dedicated Schedule Interview modal (needs candidateId from request context) */}
      {activeModal === 'SCHEDULE_INTERVIEW' && (
        <ScheduleInterviewModal
          requestId={requestId}
          selectedCandidateIds={selectedCandidateIds}
          selectedCandidateId={selectedCandidateId}
          onSuccess={handleModalSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Dedicated Pending Invoice modal (CFO selector + invoice file upload) */}
      {activeModal === 'ROUTE_TO_CFO' && (
        <PendingInvoiceModal
          requestId={requestId}
          onSuccess={handleModalSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Dedicated CFO Decision modal (shows invoice preview for IT workflow) */}
      {activeModal === 'CFO_DECISION' && (
        <CfoDecisionModal
          requestId={requestId}
          attachments={attachments}
          onSuccess={handleModalSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Dedicated CFO Decision modal (Finance Purchase Requisition — shows invoice preview) */}
      {activeModal === 'CFO_DECISION_FIN' && (
        <CfoDecisionFinModal
          requestId={requestId}
          attachments={attachments}
          onSuccess={handleModalSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Config-driven modal (non-CEO, non-schedule-interview, non-invoice, non-CFO-decision actions) */}
      {activeModal && activeModal !== 'CEO_DECISION_IT' && activeModal !== 'CEO_DECISION_HR' && activeModal !== 'SCHEDULE_INTERVIEW' && activeModal !== 'ROUTE_TO_CFO' && activeModal !== 'CFO_DECISION' && activeModal !== 'CFO_DECISION_FIN' && hasWorkflowModalConfig(activeModal) && (
        <WorkflowActionModal
          open={!!activeModal}
          requestId={requestId}
          config={activeModal === 'ROUTE_TO_CEO_HR' && executiveApproverId && executiveApproverRole
            ? hrRouteConfig({ executiveApproverId, executiveApproverRole })
            : WORKFLOW_MODAL_CONFIG[activeModal]}
          onSuccess={handleModalSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Fallback generic confirmation modal for actions without config */}
      {activeModal && !hasWorkflowModalConfig(activeModal) && (
        <FallbackConfirmModal
          open={!!activeModal}
          title={actions.find((action) => actionToModalKey(action.type) === activeModal)?.label || 'Confirm action'}
          onConfirm={async () => {
            // Attempt direct service call for unconfigured actions
            try {
              setDirectLoading(true);
              setError(null);
              // This is a safety net — most actions should have config entries
              onActionComplete();
            } catch {
              setError('Action failed');
            } finally {
              setDirectLoading(false);
              setActiveModal(null);
            }
          }}
          onClose={() => setActiveModal(null)}
          loading={directLoading}
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

interface ActionButtonProps {
  target: string;
  icon: string;
  label: string;
  description: string;
  hint?: string;
  disabled: boolean;
  onClick: () => void;
}

function ActionButton({ target, icon, label, description, hint, disabled, onClick }: ActionButtonProps) {
  const id = React.useId();
  const style = target === 'START_IT_REVIEW' || target === 'IN_REVIEW'
    ? 'bg-blue-700 text-white border-blue-700 hover:bg-blue-800'
    : target === 'CANCEL_REQUEST' || target === 'CANCELLED'
      ? 'bg-white text-gray-800 border-gray-500 hover:bg-gray-50'
      : target === 'REJECTED'
        ? 'bg-white text-red-700 border-red-600 hover:bg-red-50'
        : 'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100';
  return (
    <button
      type="button"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-description`}
      disabled={disabled}
      onClick={onClick}
      className={`w-full flex items-center gap-3 text-left border rounded-xl p-4 transition-colors focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${style}`}
    >
      <span aria-hidden="true" className="material-symbols-outlined text-xl shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span id={`${id}-label`} className="block text-sm font-bold leading-snug">{label}</span>
        <span id={`${id}-description`} className="block text-xs mt-1 leading-relaxed">
          {description}
          {hint && <span className="block mt-1 font-medium">{hint}</span>}
        </span>
      </span>
      <span aria-hidden="true" className="material-symbols-outlined text-xl shrink-0">chevron_right</span>
    </button>
  );
}

/**
 * Maps WorkflowActionType to the ModalType key used in WORKFLOW_MODAL_CONFIG.
 * Most actions map 1:1, but some have different naming conventions.
 */
function actionToModalKey(action: WorkflowActionType): string | null {
  // Direct 1:1 mappings (most actions)
  const directMap: Record<string, string> = {
    START_PROCUREMENT: 'PROCUREMENT',
    MARK_HARDWARE_ORDERED: 'HARDWARE_ORDERED',
    MARK_HARDWARE_RECEIVED: 'HARDWARE_RECEIVED',
    MARK_SOFTWARE_PROVISIONED: 'SOFTWARE_PROVISIONED',
    MARK_FULFILLED: 'FULFILMENT',
    ASSIGN: 'ASSIGN',
    ACKNOWLEDGE_IT: 'ACKNOWLEDGE_IT',
    CEO_DECISION_IT: 'CEO_DECISION_IT',
    CEO_DECISION_HR: 'CEO_DECISION_HR',
    CTO_DECISION: 'CTO_DECISION',
    ROUTE_TO_CFO: 'ROUTE_TO_CFO',
    CFO_DECISION: 'CFO_DECISION',
    PAYMENT_DONE: 'PAYMENT_DONE',
    COMPLETE_DELIVERY: 'COMPLETE_DELIVERY',
    FIN_ACKNOWLEDGE: 'FIN_ACKNOWLEDGE',
    ROUTE_TO_CFO_FIN: 'ROUTE_TO_CFO_FIN',
    ROUTE_TO_CFO_BP: 'ROUTE_TO_CFO_BP',
    CEO_DECISION_FIN: 'CEO_DECISION_FIN',
    CFO_DECISION_FIN: 'CFO_DECISION_FIN',
    REASSIGN_GROUP_DCEO_APPROVER_FIN: 'REASSIGN_GROUP_DCEO_APPROVER_FIN',
    REASSIGN_CEO_APPROVER_FIN: 'REASSIGN_CEO_APPROVER_FIN',

    GROUP_DCEO_DECISION_FIN: 'GROUP_DCEO_DECISION_FIN',
    MARK_PAYMENT_COMPLETE_FIN: 'MARK_PAYMENT_COMPLETE_FIN',
    CLOSE_TICKET_FIN: 'CLOSE_TICKET_FIN',
    CLOSE_BUDGET_PROPOSAL: 'CLOSE_BUDGET_PROPOSAL',
    SUBMIT_FOR_CEO_ESM: 'SUBMIT_FOR_CEO_ESM',
    REASSIGN_CEO_APPROVER_ESM: 'REASSIGN_CEO_APPROVER_ESM',
    CEO_DECISION_ESM: 'CEO_DECISION_ESM',
    GROUP_DCEO_DECISION_ESM: 'GROUP_DCEO_DECISION_ESM',
    FIN_ACKNOWLEDGE_ESM: 'FIN_ACKNOWLEDGE_ESM',
    CFO_DECISION_ESM: 'CFO_DECISION_ESM',
    CLOSE_TRAVEL_REQUEST: 'CLOSE_TRAVEL_REQUEST',
    ROUTE_TO_CEO_HR: 'ROUTE_TO_CEO_HR',
    ROUTE_TO_GROUP_DCEO_HR: 'ROUTE_TO_GROUP_DCEO_HR',
    GROUP_DCEO_DECISION_HR: 'GROUP_DCEO_DECISION_HR',
    MARK_JOB_POSTED: 'MARK_JOB_POSTED',
    UPLOAD_RESUME: 'UPLOAD_RESUME',
    SCHEDULE_INTERVIEW: 'SCHEDULE_INTERVIEW',
    UPDATE_SCREENING: 'UPDATE_SCREENING',
    UPLOAD_LOA: 'UPLOAD_LOA',
    ROUTE_LOA_FOR_APPROVAL: 'ROUTE_LOA_FOR_APPROVAL',
    UPLOAD_SIGNED_LOA: 'UPLOAD_SIGNED_LOA',
    FROM_ENTITY_APPROVE: 'FROM_ENTITY_APPROVE',
    FROM_ENTITY_REJECT: 'FROM_ENTITY_REJECT',
    TO_ENTITY_APPROVE: 'TO_ENTITY_APPROVE',
    TO_ENTITY_REJECT: 'TO_ENTITY_REJECT',
    MANAGER_APPROVE_EXPENSE: 'MANAGER_APPROVE_EXPENSE',
    MANAGER_REJECT_EXPENSE: 'MANAGER_REJECT_EXPENSE',
    FINANCE_HEAD_APPROVE_EXPENSE: 'FINANCE_HEAD_APPROVE_EXPENSE',
    FINANCE_HEAD_REJECT_EXPENSE: 'FINANCE_HEAD_REJECT_EXPENSE',
    MARK_EXPENSE_PAYMENT_COMPLETE: 'MARK_EXPENSE_PAYMENT_COMPLETE',
    INTERVIEW_FEEDBACK: 'INTERVIEW_FEEDBACK',
  };
  return directMap[action] ?? null;
}

/* ------------------------------------------------------------------ */
/*  Fallback confirmation modal (safety net)                           */
/* ------------------------------------------------------------------ */

interface FallbackConfirmModalProps {
  open: boolean;
  title: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
}

const FallbackConfirmModal: React.FC<FallbackConfirmModalProps> = ({
  open,
  title: rawTitle,
  onConfirm,
  onClose,
  loading = false,
}) => {
  // Ensure title is always a string
  const title = String(rawTitle);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full mx-4 p-6">
        <h3 className="text-lg font-bold text-gray-900 mb-4">
          {title}
        </h3>
        <p className="text-sm text-gray-600 mb-6">
          Are you sure you want to proceed with this action?
        </p>
        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-bold text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 text-sm font-bold text-white bg-[#0052cc] rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Processing...' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DecisionPanel;
