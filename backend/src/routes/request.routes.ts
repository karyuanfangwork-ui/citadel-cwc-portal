import { Router } from 'express';
import { previewHistoricalHrCeoRequest, authorizeHistoricalHrCeoRequest, executeHistoricalHrCeoRequest,
    historicalHrCeoAuthorizationSchema, historicalHrCeoExecutionSchema } from '../controllers/historicalHrCeoPreview.controller';
import { requestController } from '../controllers/request.controller';
import { getAgentDashboardController } from '../controllers/agent-dashboard.controller';
import { exportRequestPdf } from '../controllers/requestPdf.controller';
import { exportRequestsXlsx } from '../controllers/requestExport.controller';
import participantRoutes from './participant.routes';
import { authenticate, authorize, requirePermission } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { uploadSingleFile } from '../middleware/upload.middleware';
import { authorizeResource, loadRequestScopeFromParam } from '../middleware/authorizeResource.middleware';
import { createRequestSchema, updateRequestSchema, addActivitySchema } from '../validators/request.validator';
import { agentDashboardQuerySchema } from '../validators/agent-dashboard.validator';
import {
    hrExecutiveApproverOverrideSchema,
    hrExecutiveChoiceSchema,
    overrideHrExecutiveApproverChoice,
    putHrExecutiveApproverChoice,
} from '../controllers/hrExecutiveChoice.controller';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Disabled-by-default exact-record maintenance; separate authorizer/executor identities.
router.get('/maintenance/historical-hr-ceo/:reference/preview', authorize('ADMIN'), previewHistoricalHrCeoRequest);
router.post('/maintenance/historical-hr-ceo/:reference/authorize', authorize('ADMIN'), validate(historicalHrCeoAuthorizationSchema), authorizeHistoricalHrCeoRequest);
router.post('/maintenance/historical-hr-ceo/:reference/execute', authorize('ADMIN'), validate(historicalHrCeoExecutionSchema), executeHistoricalHrCeoRequest);

// Static dashboard path must precede the request-id route.
router.get('/agent-dashboard', validate(agentDashboardQuerySchema), getAgentDashboardController);

/**
 * @route   GET /api/v1/requests
 * @desc    Get all requests (with filters and pagination)
 * @access  Private — visibility scoped by policy service (P02-09)
 */
router.get('/', requestController.getAllRequests);
router.get('/my-summary', requestController.getMySummary);

/**
 * @route   POST /api/v1/requests
 * @desc    Create a new request
 * @access  Private
 */
router.post('/', validate(createRequestSchema), requestController.createRequest);

/**
 * @route   GET /api/v1/requests/pending-approvals
 * @desc    Get all requests pending current user's approval
 * @access  Private — requirePermission('request:approve') + authorizeResource
 */
router.get('/pending-approvals', requirePermission('request:approve'), requestController.getPendingApprovals);

/**
 * @route   POST /api/v1/requests/bulk-action
 * @desc    Bulk approve or reject requests
 * @access  Private
 */
router.post('/bulk-action', requirePermission('request:approve'), requestController.bulkAction);

/**
 * @route   GET /api/v1/requests/:id/available-transitions
 * @desc    Get active workflow transitions available to the current actor
 * @access  Private — authorizeResource ensures request access
 */
router.get('/:id/available-transitions', authorizeResource(loadRequestScopeFromParam('id'), 'read'), requestController.getAvailableTransitions);

/**
 * @route   GET /api/v1/requests/recent-services
 * @desc    Get recently used request types for current user
 * @access  Private
 */
router.get('/recent-services', requestController.recentServices);

/**
 * @route   POST /api/v1/requests/export/xlsx
 * @desc    Export multiple tickets as Excel
 * @access  Private (Agent/Admin — request:export)
 */
router.post('/export/xlsx', requirePermission('request:export'), exportRequestsXlsx);

/**
 * @route   GET /api/v1/requests/:id
 * @desc    Get request by ID
 * @access  Private — P02-09: authorizeResource as defense-in-depth;
 *          controller also calls assertRequestAccess for full policy evaluation.
 */
router.get('/:id', authorizeResource(loadRequestScopeFromParam('id'), 'read'), requestController.getRequestById);

// Requester-only pre-routing choice; authorization is checked against the request itself.
router.put('/:id/executive-approver-choice', validate(hrExecutiveChoiceSchema), putHrExecutiveApproverChoice);

// Admin override is limited to pre-routing NEW_HIRING requests and is audited with a required reason.
router.put(
    '/:id/executive-approver-choice/admin-override',
    authorize('ADMIN'),
    validate(hrExecutiveApproverOverrideSchema),
    overrideHrExecutiveApproverChoice
);

/**
 * @route   PUT /api/v1/requests/:id
 * @desc    Update request
 * @access  Private — authorizeResource + validate
 */
router.put('/:id', authorizeResource(loadRequestScopeFromParam('id'), 'update'), validate(updateRequestSchema), requestController.updateRequest);

/**
 * @route   DELETE /api/v1/requests/:id
 * @desc    Delete request (soft delete)
 * @access  Private — requirePermission + authorizeResource
 */
router.delete('/:id', requirePermission('request:delete'), authorizeResource(loadRequestScopeFromParam('id'), 'delete'), requestController.deleteRequest);

/**
 * @route   GET /api/v1/requests/:id/export/pdf
 * @desc    Export single ticket as PDF
 * @access  Private (Agent/Admin — request:export + authorizeResource)
 */
router.get('/:id/export/pdf', requirePermission('request:export'), authorizeResource(loadRequestScopeFromParam('id'), 'export'), exportRequestPdf);

/**
 * @route   GET /api/v1/requests/:id/activities
 * @desc    Get request activities/timeline
 * @access  Private — authorizeResource ensures request access
 */
router.get('/:id/activities', authorizeResource(loadRequestScopeFromParam('id'), 'read'), requestController.getRequestActivities);

/**
 * @route   POST /api/v1/requests/:id/activities
 * @desc    Add activity/comment to request
 * @access  Private — authorizeResource ensures request access
 */
router.post(
    '/:id/activities',
    authorizeResource(loadRequestScopeFromParam('id'), 'update'),
    validate(addActivitySchema),
    requestController.addActivity
);

/**
 * @route   POST /api/v1/requests/:id/attachments
 * @desc    Upload attachment to request
 * @access  Private — authorizeResource + upload
 */
router.post(
    '/:id/attachments',
    authorizeResource(loadRequestScopeFromParam('id'), 'update'),
    uploadSingleFile('file'),
    requestController.uploadAttachment
);

/**
 * @route   GET /api/v1/requests/:id/attachments/:attachmentId
 * @desc    Download attachment
 * @access  Private — authorizeResource as defense-in-depth (controller also checks)
 */
router.get('/:id/attachments/:attachmentId', authorizeResource(loadRequestScopeFromParam('id'), 'read'), requestController.downloadAttachment);

/**
 * @route   DELETE /api/v1/requests/:id/attachments/:attachmentId
 * @desc    Delete attachment
 * @access  Private — authorizeResource
 */
router.delete('/:id/attachments/:attachmentId', authorizeResource(loadRequestScopeFromParam('id'), 'update'), requestController.deleteAttachment);

/**
 * @route   PUT /api/v1/requests/:id/assign
 * @desc    Assign request to agent
 * @access  Private (requirePermission('request:assign') + authorizeResource)
 */
router.put('/:id/assign', requirePermission('request:assign'), authorizeResource(loadRequestScopeFromParam('id'), 'assign'), requestController.assignRequest);

/**
 * @route   PUT /api/v1/requests/:id/status
 * @desc    Update request status
 * @access  Private (requirePermission('request:update') + authorizeResource)
 */
router.put('/:id/status', requirePermission('request:update'), authorizeResource(loadRequestScopeFromParam('id'), 'update'), requestController.updateStatus);

// Participant routes — the participant controller uses assertRequestAccess internally
router.use('/:id/participants', participantRoutes);

export default router;