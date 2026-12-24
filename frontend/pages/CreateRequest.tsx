import React from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import Breadcrumbs from '../src/components/Breadcrumbs';
import { requestService } from '../src/services/request.service';
import { useToast } from '../src/context/ToastContext';
import { friendlyMessage } from '../src/utils/errorMessages';
import { validateFormValues } from '../src/utils/requestValidation';
import { useCreateRequestWizard, WizardStep } from '../src/components/create-request/useCreateRequestWizard';
import WizardStepper from '../src/components/create-request/WizardStepper';
import StepRequestType from '../src/components/create-request/StepRequestType';
import StepDetails from '../src/components/create-request/StepDetails';
import StepReview from '../src/components/create-request/StepReview';
import RecentServices from '../src/components/create-request/RecentServices';
import { useDraftSave, DraftSaveChip } from '../src/components/create-request/useDraftSave';
import { useAuth } from '../src/context/AuthContext';

const WIZARD_STEPS: { id: WizardStep; label: string; icon: string }[] = [
  { id: 'type', label: 'Request Type', icon: 'category' },
  { id: 'details', label: 'Details', icon: 'edit_note' },
  { id: 'review', label: 'Review & Submit', icon: 'task_alt' },
];

const CreateRequest = () => {
    const { deskId, categoryId, deskType } = useParams<{ deskId: string; categoryId: string; deskType: string }>();
    const navigate = useNavigate();
    const toast = useToast();
    const { user } = useAuth();

    const [params] = useSearchParams();
    const wizard = useCreateRequestWizard(deskId!, categoryId!, deskType!, params.get('type'));

    // Draft auto-save with localStorage
    const draftKey = `request_${deskId}_${categoryId}_${wizard.selectedRequestType?.id || 'unselected'}`;
    const { hasDraft, lastSaved, restoreDraft, clearDraft } = useDraftSave(
        draftKey,
        wizard.formData,
        wizard.setFormData,
    );

    const handleRestoreDraft = () => {
        const restored = restoreDraft();
        if (restored && wizard.selectedRequestType && wizard.step === 'type') {
            wizard.setStep('details');
        }
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!deskId || !wizard.selectedRequestType) return;
        if (wizard.isRoleBlocked) return;

        try {
          wizard.setSubmitting(true);
          wizard.setError(null);

          if (wizard.selectedRequestType.code === 'NEW_HIRING' &&
              (!wizard.formData.executiveApproverId || !wizard.formData.executiveApproverRole)) {
            wizard.setError('Select an executive approver before submitting.');
            return;
          }

          // P03 Task 13: Final validation before submit using published form schema
          if (wizard.selectedRequestType?.formConfig) {
            const failures = validateFormValues(
              wizard.selectedRequestType.formConfig,
              wizard.formData.customFields,
            );
            if (failures.length > 0) {
              wizard.setError(failures.map(f => f.message).join('. '));
              return;
            }
          }

          const request = await requestService.createRequest({
                serviceDeskId: deskId,
                requestTypeId: wizard.selectedRequestType.id,
                formVersion: wizard.selectedRequestType.formConfigVersion,
                summary: wizard.formData.summary.trim() || wizard.autoSummary,
                description: wizard.formData.description,
                priority: wizard.formData.urgency as any,
                customFields: wizard.formData.customFields,
                ...(wizard.selectedRequestType.code === 'NEW_HIRING' ? {
                    executiveApproverId: wizard.formData.executiveApproverId,
                    executiveApproverRole: wizard.formData.executiveApproverRole,
                } : {}),
                isConfidential: wizard.isAutoConfidential ? true : wizard.formData.isConfidential
            });

            clearDraft(); // Clear draft on successful submit
            navigate(`/request/${(request as any).referenceNumber || request.id}`);
            toast.success('Request Created', 'Your request has been submitted successfully.');
        } catch (err: any) {
            console.error('Error creating request:', err);
            wizard.setError(friendlyMessage(err, 'Failed to create request. Please try again.'));
        } finally {
            wizard.setSubmitting(false);
        }
    };

    if (wizard.loading) {
        return (
            <div className="max-w-[1240px] mx-auto px-6 py-12 flex justify-center items-center h-[60vh]">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-700"></div>
            </div>
        );
    }

    const isUploading = Object.values(wizard.uploadingFields).some(Boolean);

    return (
        <div className="max-w-[1240px] mx-auto px-6 py-12">
            {/* Breadcrumbs */}
            <Breadcrumbs items={[
                { label: 'Home', to: '/' },
                { label: wizard.getDeskName(), to: `/${deskType}` },
                { label: wizard.category?.name || 'Category' },
                { label: 'New Request' },
            ]} />

            {/* Header */}
            <div className="mb-10">
                <h1 className="text-4xl font-bold text-text-primary mb-2">
                    {wizard.category?.name || 'Get help'}
                </h1>
                <p className="text-text-secondary text-lg">
                    Tell us what you need help with and we'll get back to you as soon as possible.
                </p>
            </div>

            {/* Recently Used Services - quick access */}
            {wizard.step === 'type' && (
                <RecentServices deskSlug={deskType} className="mb-8" />
            )}

            {/* Draft save indicator */}
            {hasDraft && (
                <div className="mb-4">
                    <DraftSaveChip
                        hasDraft={hasDraft}
                        lastSaved={lastSaved}
                        onRestore={handleRestoreDraft}
                        onClear={clearDraft}
                    />
                </div>
            )}

            <div>
                {/* Main Form Area */}
                <div className="w-full max-w-[800px]">
                    <div className="bg-white rounded-cwc-xl border border-cwc-border shadow-cwc-sm overflow-hidden border-t-4 border-t-brand-700/10">
                        {/* Wizard Stepper */}
                        <div className="px-8 pt-8">
                            <WizardStepper steps={WIZARD_STEPS} currentStep={wizard.step} />
                        </div>

                        <form onSubmit={handleSubmit} className="px-8 pb-8 space-y-8">
                            {/* P03 Task 13: Step-transition validation errors */}
                            {wizard.validationErrors.length > 0 && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-cwc-md text-red-700 text-sm">
                                    {wizard.validationErrors.map((msg, i) => (
                                        <p key={i}>{msg}</p>
                                    ))}
                                </div>
                            )}

                            {/* Step Content */}
                            {wizard.step === 'type' && (
                                <StepRequestType
                                    requestTypes={wizard.requestTypes}
                                    selectedRequestType={wizard.selectedRequestType}
                                    onSelectType={wizard.setSelectedRequestType}
                                    loading={false}
                                    error={wizard.error}
                                    workflow={wizard.workflow}
                                />
                            )}

                            {wizard.step === 'details' && (
                                <StepDetails
                                    currentUserId={user?.id}
                                    formData={wizard.formData}
                                    setFormData={wizard.setFormData}
                                    selectedRequestType={wizard.selectedRequestType}
                                    entityOptions={wizard.entityOptions}
                                    ceoOptions={wizard.ceoOptions}
                                    ceoOptionsError={wizard.ceoOptionsError}
                                    uploadingFields={wizard.uploadingFields}
                                    setUploadingFields={wizard.setUploadingFields}
                                    isRoleBlocked={wizard.isRoleBlocked}
                                    deskType={deskType!}
                                    submitting={wizard.submitting}
                                    error={wizard.error}
                                    setError={wizard.setError}
                                    handleCustomFieldChange={wizard.handleCustomFieldChange}
                                    autoSummary={wizard.autoSummary}
                                    isAutoSummary={wizard.isAutoSummary}
                                    isAutoConfidential={wizard.isAutoConfidential}
                                />
                            )}

                            {wizard.step === 'review' && (
                                <StepReview
                                    formData={wizard.formData}
                                    selectedRequestType={wizard.selectedRequestType}
                                    deskType={deskType!}
                                    entityOptions={wizard.entityOptions}
                                    ceoOptions={wizard.ceoOptions}
                                    isRoleBlocked={wizard.isRoleBlocked}
                                    autoSummary={wizard.autoSummary}
                                    isAutoConfidential={wizard.isAutoConfidential}
                                    workflow={wizard.workflow}
                                />
                            )}

                            {/* Navigation Buttons */}
                            <div className="pt-6 flex items-center gap-6 border-t border-cwc-border">
                                {wizard.step !== 'type' && (
                                    <button
                                        type="button"
                                        onClick={wizard.back}
                                        className="px-6 py-3 text-text-secondary font-bold hover:text-text-primary transition-colors flex items-center gap-2"
                                    >
                                        <span className="material-symbols-outlined text-lg">arrow_back</span>
                                        Back
                                    </button>
                                )}

                                {wizard.step !== 'review' && (
                                    <button
                                        type="button"
                                        onClick={wizard.next}
                                        disabled={!wizard.canProceed}
                                        className="px-10 py-3 bg-brand-700 text-white font-bold rounded-cwc-md hover:bg-brand-900 transition-all shadow-cwc-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Next
                                        <span className="material-symbols-outlined text-lg">arrow_forward</span>
                                    </button>
                                )}

                                {wizard.step === 'review' && (
                                    <button
                                        type="submit"
                                        disabled={wizard.submitting || wizard.isRoleBlocked || isUploading}
                                        className="px-10 py-3 bg-brand-700 text-white font-bold rounded-cwc-md hover:bg-brand-900 transition-all shadow-cwc-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {wizard.submitting ? 'Sending...' : isUploading ? 'Uploading...' : 'Send Request'}
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => navigate(-1)}
                                    className="px-6 py-3 text-text-secondary font-bold hover:text-text-primary transition-colors"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CreateRequest;