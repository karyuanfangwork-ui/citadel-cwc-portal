import React, { useState } from 'react';
import type { WorkflowJourney } from '../request/useRequestDetail';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import WorkflowStepper from './WorkflowStepper';
import DecisionPanel from './DecisionPanel';
import ApprovalChain from './ApprovalChain';
import SLAIndicator from './SLAIndicator';
import ParticipantsSection from './ParticipantsSection';
import type { AvailableTransition } from '../../services/request.service';

interface ApprovalEntry {
  id: string;
  approverId: string;
  approverType: string;
  status: string;
  comments: string | null;
  createdAt: string;
  updatedAt: string;
  approver: { id: string; firstName: string; lastName: string; email: string };
  entity: { id: string; name: string; code: string } | null;
}

interface AssignmentInfo {
  id: string;
  firstName: string;
  lastName: string;
}

interface WorkflowCockpitProps {
  workflowJourney?: WorkflowJourney;
  /** Request data */
  request: {
    id: string;
    status: string;
    slaDueAt?: string | null;
    slaPausedAt?: string | null;
    slaPauseDurationMs?: number | bigint | null;
    createdAt: string;
    resolvedAt?: string | null;
    referenceNumber?: string;
    priority?: string;
    serviceDeskName?: string;
    serviceDeskCode: string;
    requestTypeName?: string;
    requestTypeCode?: string;
    executiveApproverId?: string | null;
    executiveApproverRole?: 'CEO' | 'GROUP_DCEO' | null;
    workflowCode?: string;
    requesterId?: string;
    requesterName?: string;
    requiresApproval?: boolean;
    assignedToId?: string | null;
    assignedTo?: AssignmentInfo | null;
    assignedTeam?: string | null;
    isConfidential?: boolean;
  };

  /** Current user info */
  user: {
    id: string;
    roles: string[];
    name?: string;
    permissions?: string[];
    agentTeam?: string | null;
  };

  /** Workflow steps from request type */
  workflowSteps?: { step: string; label: string; order: number; isFinal?: boolean }[];

  /** Approval entries */
  approvals?: ApprovalEntry[];

  /** Resume/LOA/screening state flags */
  hasResumes?: boolean;
  allCandidatesComplete?: boolean;
  screeningCompleted?: boolean;
  hasLOA?: boolean;
  hasSignedLOA?: boolean;
  selectedCandidateId?: string;
  selectedCandidateIds?: string[];
  candidateNames?: string[];

  /** Request attachments (for invoice preview in CFO decision) */
  attachments?: { id: string; fileName: string; storageUrl: string; mimeType: string; createdAt: string }[];

  /** Callback after any action completes (triggers refetch) */
  onActionComplete: () => void;

  /** Direct-action callbacks (non-modal) */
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
  onResolveRequest?: () => void;
  onCancelRequest?: () => void;
  availableTransitions?: AvailableTransition[] | null;
  onWorkflowTransition?: (toStatus: string, comment?: string) => Promise<void>;

  /** Offboarding pre-conditions state for gating the Advance button in DecisionPanel */
  offboardingPreConditionsMet?: boolean;

  /** Opens the proper Upload Resume modal (with file picker, candidate name, doc type) */
  onUploadResume?: () => void;

}

const WorkflowCockpit: React.FC<WorkflowCockpitProps> = ({
  request,
  user,
  workflowSteps,
  workflowJourney,
  approvals = [],
  hasResumes = false,
  allCandidatesComplete,
  screeningCompleted = false,
  hasLOA = false,
  hasSignedLOA = false,
  selectedCandidateId,
  selectedCandidateIds,
  candidateNames = [],
  attachments = [],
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
  availableTransitions = null,
  onWorkflowTransition,
  offboardingPreConditionsMet = true,
  onUploadResume,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const sheet = useFocusTrap(mobileExpanded);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const closeSheet = () => {
    setMobileExpanded(false);
    trigger.current?.focus();
  };

  React.useEffect(() => {
    if (!mobileExpanded || !window.matchMedia) return;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const collapse = () => { if (desktop.matches) setMobileExpanded(false); };
    desktop.addEventListener('change', collapse);
    return () => desktop.removeEventListener('change', collapse);
  }, [mobileExpanded]);

  const currentStep = workflowSteps?.find(step => step.step === request.status);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        aria-expanded={mobileExpanded}
        aria-label="Workflow Actions"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between border-t border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-900 shadow-lg lg:hidden"
        onClick={() => setMobileExpanded(true)}
      >
        Workflow Actions
        <span aria-hidden="true" className="material-symbols-outlined">expand_less</span>
      </button>
      {mobileExpanded && (
        <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden" onClick={closeSheet} />
      )}
      <div
        ref={sheet}
        role={mobileExpanded ? 'dialog' : 'complementary'}
        aria-modal={mobileExpanded || undefined}
        aria-label="Workflow"
        onKeyDown={event => {
          if (mobileExpanded && event.key === 'Escape' && !event.defaultPrevented) closeSheet();
        }}
        className={mobileExpanded
          ? 'fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-white shadow-xl lg:hidden'
          : 'hidden min-w-0 self-start lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto lg:pb-4'}
      >
        {mobileExpanded && (
          <button type="button" aria-label="Close workflow" onClick={closeSheet}
            className="absolute right-2 top-2 flex size-10 items-center justify-center text-gray-600">
            <span aria-hidden="true" className="material-symbols-outlined">close</span>
          </button>
        )}
        <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white shadow-sm">
          <div className="p-4">
            <WorkflowStepper request={request} workflowSteps={workflowSteps} workflowJourney={workflowJourney} />
          </div>
          <div className="space-y-3 p-4 empty:hidden">
            <SLAIndicator
              slaDueAt={request.slaDueAt}
              slaPausedAt={request.slaPausedAt}
              slaPauseDurationMs={request.slaPauseDurationMs}
              status={request.status}
              isFinal={currentStep?.isFinal}
              resolvedAt={request.resolvedAt}
            />
            <DecisionPanel
              requestId={request.id}
              status={request.status}
              userRoles={user.roles}
              userId={user.id}
              assignedTo={request.assignedTo}
              assignedTeam={request.assignedTeam}
              approvals={approvals}
              requestTypeName={request.requestTypeName}
              requestTypeCode={request.requestTypeCode}
              executiveApproverId={request.executiveApproverId}
              executiveApproverRole={request.executiveApproverRole}
              workflowCode={request.workflowCode}
              serviceDeskCode={request.serviceDeskCode}
              serviceDeskName={request.serviceDeskName}
              referenceNumber={request.referenceNumber}
              priority={request.priority}
              requesterName={request.requesterName}
              createdAt={request.createdAt}
              slaDueAt={request.slaDueAt}
              requesterId={request.requesterId}
              requiresApproval={request.requiresApproval}
              agentTeam={user.agentTeam ?? undefined}
              hasResumes={hasResumes}
              allCandidatesComplete={allCandidatesComplete}
              screeningCompleted={screeningCompleted}
              hasLOA={hasLOA}
              hasSignedLOA={hasSignedLOA}
              selectedCandidateId={selectedCandidateId}
              selectedCandidateIds={selectedCandidateIds}
              candidateNames={candidateNames}
              attachments={attachments}
              onActionComplete={onActionComplete}
              onRouteToManager={onRouteToManager}
              onManagerDecision={onManagerDecision}
              onLOAApproval={onLOAApproval}
              onIssueLOA={onIssueLOA}
              onMarkLOAAccepted={onMarkLOAAccepted}
              onInterviewFeedback={onInterviewFeedback}
              onAdvanceOnboardingPhase={onAdvanceOnboardingPhase}
              onCompleteOnboarding={onCompleteOnboarding}
              onAdvanceOffboardingPhase={onAdvanceOffboardingPhase}
              onCompleteOffboarding={onCompleteOffboarding}
              onResolveRequest={onResolveRequest}
              onCancelRequest={onCancelRequest}
              availableTransitions={availableTransitions}
              onWorkflowTransition={onWorkflowTransition}
              offboardingPreConditionsMet={offboardingPreConditionsMet}
              onUploadResume={onUploadResume}
            />
          </div>

          {/* ApprovalChain */}
          {approvals.length > 0 && (
            <div className="p-4">
              <ApprovalChain approvals={approvals} />
            </div>
          )}

          {/* Participants */}
          <div className="p-4">
            <ParticipantsSection
              requestId={request.id}
              canEdit={user.roles.includes('ADMIN') || user.roles.includes('AGENT') || user.id === request.requesterId}
            />
          </div>
        </div>
      </div>
    </>
  );
};

export default WorkflowCockpit;
