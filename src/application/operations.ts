/**
 * Operations — the public API surface.
 *
 * Every mutation goes through a deterministic application service.
 * The agent never calls these directly — it proposes commands that the UI
 * submits here after obtaining user confirmation where needed.
 */

import type { BlocksContext } from "@aws-blocks/core";
import { v4 as uuidv4 } from "uuid";
import {
  CreateRequestCommandSchema,
  ContributeProviderCommandSchema,
  ReviewProviderCommandSchema,
  ServiceCategorySchema,
  IdSchema,
  AssignWorkerCommandSchema,
  AssignProviderCommandSchema,
  RespondToAssignmentCommandSchema,
  SubmitEvidenceCommandSchema,
  ConfirmResolutionCommandSchema,
  DisputeResolutionCommandSchema,
  RequestApprovalCommandSchema,
  DecideApprovalCommandSchema,
  CreateGatePassCommandSchema,
  RevokeGatePassCommandSchema,
  RecordGateEntryCommandSchema,
  EscalateRequestCommandSchema,
  CancelRequestCommandSchema,
  ProvideInfoCommandSchema,
  type CreateRequestCommand,
  type ContributeProviderCommand,
  type ReviewProviderCommand,
  type AssignWorkerCommand,
  type AssignProviderCommand,
  type RespondToAssignmentCommand,
  type SubmitEvidenceCommand,
  type ConfirmResolutionCommand,
  type DisputeResolutionCommand,
  type RequestApprovalCommand,
  type DecideApprovalCommand,
  type CreateGatePassCommand,
  type RevokeGatePassCommand,
  type RecordGateEntryCommand,
  type EscalateRequestCommand,
  type CancelRequestCommand,
  type ProvideInfoCommand,
  type MaintenanceRequest,
} from "../domain/schemas.js";
import {
  requests,
  providers,
  communities,
  workersTable,
  assignments,
  approvals,
  gatePasses,
  evidence,
  auditEvents,
  notificationsTable,
  digestsTable,
  agentTurnsTable,
  evidenceBucket,
} from "../adapters/blocks/resources.js";
import { resolveUser, requireCommunity, canReadRequest } from "./identity.js";
import { buildNewRequest, transitionRequest } from "./requests.js";
import { buildPendingProvider, applyProviderReview } from "./providers.js";
import {
  requireRole,
  canValidateRequest,
  canViewWorkerInbox,
  canGenerateDigest,
  canAssignWork,
} from "../domain/authorization.js";
import {
  buildWorkerAssignment,
  buildProviderAssignment,
  applyAssignmentResponse,
  ASSIGNMENT_TIMEOUT_MS,
} from "./assignments.js";
import { buildApprovalRequest, applyApprovalDecision } from "./approvals.js";
import { buildGatePass, revokeGatePass, recordGateAction } from "./gate-passes.js";
import { buildEvidenceRecord } from "./evidence.js";
import { buildDigest } from "./digest.js";
import { findEligibleProviders, selectBestCandidate } from "./routing.js";
import { processAgentTurn, type CoordinatorInput } from "../agent/coordinator.js";
import { buildNotification, attemptDelivery } from "../adapters/local/notifications.js";
import {
  scheduleAssignmentTimeout,
  scheduleReminder,
} from "../adapters/local/workflow.js";

function now(): Date {
  return new Date();
}

export function createOperations(context: BlocksContext) {
  return {
    // -------------------------------------------------------------------------
    // Profile / community
    // -------------------------------------------------------------------------

    async getMyProfile() {
      const user = await resolveUser(context);
      const available = [];
      for await (const community of communities.query({ where: { tenantId: { equals: user.tenantId } } })) {
        try {
          await requireCommunity(user, community.communityId);
          available.push({ communityId: community.communityId, name: community.name });
        } catch { /* inaccessible */ }
      }
      return { displayName: user.displayName, role: user.role, language: user.language, communities: available };
    },

    // -------------------------------------------------------------------------
    // Request submission and status
    // -------------------------------------------------------------------------

    async createRequest(input: CreateRequestCommand) {
      const user = await resolveUser(context);
      const command = CreateRequestCommandSchema.parse(input);
      await requireCommunity(user, command.location.communityId);
      const request = buildNewRequest({
        tenantId: user.tenantId,
        actorUserId: user.userId,
        actorRole: user.role,
        communityId: command.location.communityId,
        command,
        now: now(),
      });
      await requests.put(request, { ifNotExists: true });

      // Notify the resident
      const n = buildNotification({
        tenantId: user.tenantId,
        recipientUserId: user.userId,
        templateKey: "REQUEST_CREATED",
        language: user.language as "en" | "kn" | "hi",
        payload: { requestId: request.requestId },
        now: now(),
      });
      await notificationsTable.put(attemptDelivery(n, now()));

      // Audit
      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "REQUEST_CREATED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: command.location.communityId,
        payload: { status: request.status, category: request.category ?? "" },
        occurredAt: now().toISOString(),
      });

      return { requestId: request.requestId, status: request.status };
    },

    async getRequest(requestId: string) {
      const user = await resolveUser(context);
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);
      if (!await canReadRequest(user, request)) throw new Error("Request access denied");
      return request;
    },

    async listRequests(communityId: string) {
      const user = await resolveUser(context);
      await requireCommunity(user, IdSchema.parse(communityId));
      const result: MaintenanceRequest[] = [];
      for await (const request of requests.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (request.submittedForCommunityId === communityId && await canReadRequest(user, request)) {
          result.push(request);
        }
      }
      return result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    },

    async provideInfo(input: ProvideInfoCommand) {
      const user = await resolveUser(context);
      const command = ProvideInfoCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      if (request.submittedByUserId !== user.userId && !["AMC_MANAGER", "PLATFORM_ADMIN"].includes(user.role)) {
        throw new Error("You can only provide info for your own requests");
      }

      const ts = now().toISOString();
      const updated: MaintenanceRequest = {
        ...request,
        missingFields: [],
        workingDescription: command.updatedMessage ?? request.workingDescription,
        status: "SUBMITTED",
        updatedAt: ts,
        version: request.version + 1,
      };
      await requests.put(updated, { ifFieldEquals: { version: request.version } });
      return { requestId: updated.requestId, status: updated.status };
    },

    // -------------------------------------------------------------------------
    // Validation (manager/reviewer)
    // -------------------------------------------------------------------------

    async validateRequest(requestId: string) {
      const user = await resolveUser(context);
      requireRole(user.role, canValidateRequest, "validate a request");
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const updated = transitionRequest(request, "VALIDATE", user.role, now());
      await requests.put(updated, { ifFieldEquals: { version: request.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "REQUEST_STATUS_CHANGED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: request.submittedForCommunityId,
        payload: { from: request.status, to: updated.status },
        occurredAt: now().toISOString(),
      });

      return { requestId: updated.requestId, status: updated.status };
    },

    // -------------------------------------------------------------------------
    // Assignment — offer to worker
    // -------------------------------------------------------------------------

    async assignWorker(input: AssignWorkerCommand) {
      const user = await resolveUser(context);
      const command = AssignWorkerCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const worker = await workersTable.get({ tenantId: user.tenantId, workerId: command.workerId });
      if (!worker) throw new Error("Worker not found");

      const { assignment, updatedRequest } = buildWorkerAssignment({
        tenantId: user.tenantId,
        actorRole: user.role,
        command,
        worker,
        request,
        now: now(),
      });

      await assignments.put(assignment, { ifNotExists: true });
      await requests.put(updatedRequest, { ifFieldEquals: { version: request.version } });

      // Schedule timeout job
      scheduleAssignmentTimeout({
        tenantId: user.tenantId,
        assignmentId: assignment.assignmentId,
        requestId: request.requestId,
        timeoutAt: new Date(assignment.timeoutAt),
        now: now(),
      });

      // Notify worker
      const workerUser = await usersTable_get(user.tenantId, worker.userId);
      if (workerUser) {
        const n = buildNotification({
          tenantId: user.tenantId,
          recipientUserId: worker.userId,
          templateKey: "ASSIGNMENT_OFFERED",
          language: (workerUser.language ?? "en") as "en" | "kn" | "hi",
          payload: {
            requestId: request.requestId,
            description: request.workingDescription ?? request.originalMessage,
          },
          now: now(),
        });
        await notificationsTable.put(attemptDelivery(n, now()));
      }

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "ASSIGNMENT_OFFERED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "ASSIGNMENT",
        subjectId: assignment.assignmentId,
        communityId: request.submittedForCommunityId,
        payload: { requestId: request.requestId, workerId: worker.workerId },
        occurredAt: now().toISOString(),
      });

      return { assignmentId: assignment.assignmentId, status: assignment.status };
    },

    // -------------------------------------------------------------------------
    // Assignment — offer to provider
    // -------------------------------------------------------------------------

    async assignProvider(input: AssignProviderCommand) {
      const user = await resolveUser(context);
      const command = AssignProviderCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const provider = await providers.get({ tenantId: user.tenantId, providerId: command.providerId });
      if (!provider) throw new Error("Provider not found");

      const { assignment, updatedRequest } = buildProviderAssignment({
        tenantId: user.tenantId,
        actorRole: user.role,
        command,
        provider,
        request,
        now: now(),
      });

      await assignments.put(assignment, { ifNotExists: true });
      await requests.put(updatedRequest, { ifFieldEquals: { version: request.version } });

      scheduleAssignmentTimeout({
        tenantId: user.tenantId,
        assignmentId: assignment.assignmentId,
        requestId: request.requestId,
        timeoutAt: new Date(assignment.timeoutAt),
        now: now(),
      });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "ASSIGNMENT_OFFERED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "ASSIGNMENT",
        subjectId: assignment.assignmentId,
        communityId: request.submittedForCommunityId,
        payload: { requestId: request.requestId, providerId: provider.providerId },
        occurredAt: now().toISOString(),
      });

      return { assignmentId: assignment.assignmentId, status: assignment.status };
    },

    // -------------------------------------------------------------------------
    // Worker inbox
    // -------------------------------------------------------------------------

    async getWorkerInbox() {
      const user = await resolveUser(context);
      requireRole(user.role, canViewWorkerInbox, "view worker inbox");

      // Find the worker profile for this user
      let workerId: string | undefined;
      if (user.role === "WORKER") {
        for await (const w of workersTable.query({ where: { tenantId: { equals: user.tenantId } } })) {
          if (w.userId === user.userId && w.active) {
            workerId = w.workerId;
            break;
          }
        }
        if (!workerId) throw new Error("Worker profile not found");
      }

      // Collect offered and accepted assignments for this worker
      const result = [];
      for await (const assignment of assignments.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (workerId && assignment.workerId !== workerId) continue;
        if (!["OFFERED", "ACCEPTED"].includes(assignment.status)) continue;

        const request = await requests.get({ tenantId: user.tenantId, requestId: assignment.requestId });
        if (!request) continue;

        result.push({ assignment, request });
      }

      return result.sort(
        (a, b) => new Date(b.assignment.offeredAt).getTime() - new Date(a.assignment.offeredAt).getTime(),
      );
    },

    // -------------------------------------------------------------------------
    // Respond to assignment (worker accept/reject)
    // -------------------------------------------------------------------------

    async respondToAssignment(input: RespondToAssignmentCommand) {
      const user = await resolveUser(context);
      const command = RespondToAssignmentCommandSchema.parse(input);
      const assignment = await assignments.get({ tenantId: user.tenantId, assignmentId: command.assignmentId });
      if (!assignment) throw new Error("Assignment not found");

      // Verify this worker owns the assignment
      if (user.role === "WORKER") {
        for await (const w of workersTable.query({ where: { tenantId: { equals: user.tenantId } } })) {
          if (w.userId === user.userId && w.workerId === assignment.workerId) break;
          if (w.userId === user.userId) throw new Error("This assignment is not for you");
        }
      }

      const request = await requests.get({ tenantId: user.tenantId, requestId: assignment.requestId });
      if (!request) throw new Error("Request not found");

      const { updatedAssignment, requestEvent } = applyAssignmentResponse({
        assignment,
        actorRole: user.role,
        command,
        now: now(),
      });

      const updatedRequest = transitionRequest(request, requestEvent, user.role, now());
      await assignments.put(updatedAssignment, { ifFieldEquals: { version: assignment.version } });
      await requests.put(updatedRequest, { ifFieldEquals: { version: request.version } });

      const eventType = command.response === "ACCEPT" ? "ASSIGNMENT_ACCEPTED" : "ASSIGNMENT_REJECTED";

      // Notify resident
      const templateKey = command.response === "ACCEPT" ? "ASSIGNMENT_ACCEPTED" : "ASSIGNMENT_REJECTED";
      const residentUser = await usersTable_get(user.tenantId, request.submittedByUserId);
      if (residentUser) {
        const workerUser = await usersTable_get(user.tenantId, user.userId);
        const n = buildNotification({
          tenantId: user.tenantId,
          recipientUserId: request.submittedByUserId,
          templateKey,
          language: (residentUser.language ?? "en") as "en" | "kn" | "hi",
          payload: {
            requestId: request.requestId,
            workerName: workerUser?.displayName ?? "the worker",
          },
          now: now(),
        });
        await notificationsTable.put(attemptDelivery(n, now()));
      }

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType,
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "ASSIGNMENT",
        subjectId: assignment.assignmentId,
        communityId: request.submittedForCommunityId,
        payload: { requestId: request.requestId, response: command.response },
        occurredAt: now().toISOString(),
      });

      return { assignmentId: updatedAssignment.assignmentId, status: updatedAssignment.status };
    },

    // -------------------------------------------------------------------------
    // Begin work
    // -------------------------------------------------------------------------

    async beginWork(requestId: string) {
      const user = await resolveUser(context);
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      if (request.status !== "ASSIGNED") throw new Error("Request is not in ASSIGNED state");

      const updated = transitionRequest(request, "BEGIN_WORK", user.role, now());
      await requests.put(updated, { ifFieldEquals: { version: request.version } });

      // Schedule a follow-up reminder in 24 hours
      scheduleReminder({
        tenantId: user.tenantId,
        subjectId: request.requestId,
        delayMinutes: 24 * 60,
        recipientUserId: user.userId,
        templateKey: "REMINDER",
        now: now(),
      });

      return { requestId: updated.requestId, status: updated.status };
    },

    // -------------------------------------------------------------------------
    // Evidence submission (worker completes work)
    // -------------------------------------------------------------------------

    async submitEvidence(input: SubmitEvidenceCommand) {
      const user = await resolveUser(context);
      const command = SubmitEvidenceCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const { evidenceRecord, updatedRequest } = buildEvidenceRecord({
        tenantId: user.tenantId,
        actorUserId: user.userId,
        actorRole: user.role,
        command,
        request,
        now: now(),
      });

      await evidence.put(evidenceRecord);
      await requests.put(updatedRequest, { ifFieldEquals: { version: request.version } });

      // Notify resident to confirm/dispute
      const residentUser = await usersTable_get(user.tenantId, request.submittedByUserId);
      if (residentUser) {
        const n = buildNotification({
          tenantId: user.tenantId,
          recipientUserId: request.submittedByUserId,
          templateKey: "WORK_COMPLETED",
          language: (residentUser.language ?? "en") as "en" | "kn" | "hi",
          payload: { requestId: request.requestId },
          now: now(),
        });
        await notificationsTable.put(attemptDelivery(n, now()));
      }

      // Schedule resident confirmation reminder (48 hours)
      scheduleReminder({
        tenantId: user.tenantId,
        subjectId: request.requestId,
        delayMinutes: 48 * 60,
        recipientUserId: request.submittedByUserId,
        templateKey: "REMINDER",
        now: now(),
      });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "EVIDENCE_UPLOADED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: request.submittedForCommunityId,
        payload: { evidenceId: evidenceRecord.evidenceId, type: evidenceRecord.type },
        occurredAt: now().toISOString(),
      });

      return { evidenceId: evidenceRecord.evidenceId, requestStatus: updatedRequest.status };
    },

    // -------------------------------------------------------------------------
    // Evidence upload / download — pre-signed S3 URLs via FileBucket
    // -------------------------------------------------------------------------

    async getEvidenceUploadToken(requestId: string) {
      const user = await resolveUser(context);
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      if (request.status !== "IN_PROGRESS") throw new Error("Evidence can only be uploaded for IN_PROGRESS requests");

      const evidenceId = uuidv4();
      // Storage key follows the convention in Architecture §11:
      // evidence/<tenantId>/<communityId>/<requestId>/<evidenceId>
      const storageKey = `evidence/${user.tenantId}/${request.submittedForCommunityId}/${requestId}/${evidenceId}`;
      const uploadUrl = await evidenceBucket.putUrl(storageKey, {
        expiresIn: 15 * 60, // 15 minutes — worker must upload promptly
        contentType: "image/jpeg", // browser may override; validated at submit
      });
      return { uploadUrl, storageKey, evidenceId };
    },

    async getEvidenceDownloadToken(evidenceId: string) {
      const user = await resolveUser(context);
      const ev = await evidence.get({ tenantId: user.tenantId, evidenceId: IdSchema.parse(evidenceId) });
      if (!ev) throw new Error("Evidence not found");
      // Verify the caller's tenant owns this evidence record before issuing a URL.
      if (ev.tenantId !== user.tenantId) throw new Error("Evidence access denied");
      const downloadUrl = await evidenceBucket.getUrl(ev.storageKey, {
        expiresIn: 60 * 60, // 1 hour
      });
      return { downloadUrl };
    },

    async listEvidence(requestId: string) {
      const user = await resolveUser(context);
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      if (!await canReadRequest(user, request)) throw new Error("Request access denied");
      const result: import("../domain/schemas.js").Evidence[] = [];
      for await (const ev of evidence.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (ev.requestId === requestId) result.push(ev);
      }
      return result.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
    },

    // -------------------------------------------------------------------------
    // Resident confirmation / dispute
    // -------------------------------------------------------------------------

    async confirmResolution(input: ConfirmResolutionCommand) {
      const user = await resolveUser(context);
      const command = ConfirmResolutionCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");

      if (user.role === "RESIDENT" && request.submittedByUserId !== user.userId) {
        throw new Error("You can only confirm your own requests");
      }

      const updated = transitionRequest(request, "RESIDENT_CONFIRMS", user.role, now());
      await requests.put(updated, { ifFieldEquals: { version: request.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "RESIDENT_CONFIRMED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: request.submittedForCommunityId,
        payload: { feedback: command.feedback ?? "" },
        occurredAt: now().toISOString(),
      });

      // Notify the worker/provider
      if (request.assignedWorkerId) {
        const n = buildNotification({
          tenantId: user.tenantId,
          recipientUserId: request.assignedWorkerId,
          templateKey: "RESOLVED",
          language: "en",
          payload: { requestId: request.requestId },
          now: now(),
        });
        await notificationsTable.put(attemptDelivery(n, now()));
      }

      return { requestId: updated.requestId, status: updated.status };
    },

    async disputeResolution(input: DisputeResolutionCommand) {
      const user = await resolveUser(context);
      const command = DisputeResolutionCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");

      if (user.role === "RESIDENT" && request.submittedByUserId !== user.userId) {
        throw new Error("You can only dispute your own requests");
      }

      const updated = transitionRequest(request, "RESIDENT_DISPUTES", user.role, now());
      await requests.put(updated, { ifFieldEquals: { version: request.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "RESIDENT_DISPUTED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: request.submittedForCommunityId,
        payload: { reason: command.reason },
        occurredAt: now().toISOString(),
      });

      return { requestId: updated.requestId, status: updated.status };
    },

    // -------------------------------------------------------------------------
    // Approval flow
    // -------------------------------------------------------------------------

    async requestApproval(input: RequestApprovalCommand) {
      const user = await resolveUser(context);
      const command = RequestApprovalCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const { approval, updatedRequest } = buildApprovalRequest({
        tenantId: user.tenantId,
        actorRole: user.role,
        command,
        request,
        now: now(),
      });

      await approvals.put(approval, { ifNotExists: true });
      await requests.put(updatedRequest, { ifFieldEquals: { version: request.version } });

      // Notify manager(s) — in local mode, notify the seeded AMC manager
      const n = buildNotification({
        tenantId: user.tenantId,
        recipientUserId: "user-manager-001",
        templateKey: "APPROVAL_REQUIRED",
        language: "en",
        payload: {
          requestId: request.requestId,
          reason: command.reason,
          amount: String(command.amountInRupees ?? 0),
        },
        now: now(),
      });
      await notificationsTable.put(attemptDelivery(n, now()));

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "APPROVAL_REQUESTED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "APPROVAL",
        subjectId: approval.approvalId,
        communityId: request.submittedForCommunityId,
        payload: { requestId: request.requestId, amount: String(command.amountInRupees ?? 0) },
        occurredAt: now().toISOString(),
      });

      return { approvalId: approval.approvalId, requestStatus: updatedRequest.status };
    },

    async decideApproval(input: DecideApprovalCommand) {
      const user = await resolveUser(context);
      const command = DecideApprovalCommandSchema.parse(input);
      const approval = await approvals.get({ tenantId: user.tenantId, approvalId: command.approvalId });
      if (!approval) throw new Error("Approval not found");

      const request = await requests.get({ tenantId: user.tenantId, requestId: approval.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const { updatedApproval, updatedRequest } = applyApprovalDecision({
        approval,
        request,
        actorUserId: user.userId,
        actorRole: user.role,
        command,
        now: now(),
      });

      await approvals.put(updatedApproval, { ifFieldEquals: { version: approval.version } });
      await requests.put(updatedRequest, { ifFieldEquals: { version: request.version } });

      if (updatedRequest.status === "ESCALATED") {
        const n = buildNotification({
          tenantId: user.tenantId,
          recipientUserId: request.submittedByUserId,
          templateKey: "ESCALATED",
          language: "en",
          payload: { requestId: request.requestId, reason: "Approval was rejected" },
          now: now(),
        });
        await notificationsTable.put(attemptDelivery(n, now()));
      }

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "APPROVAL_DECIDED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "APPROVAL",
        subjectId: approval.approvalId,
        communityId: request.submittedForCommunityId,
        payload: { decision: command.decision, requestId: request.requestId },
        occurredAt: now().toISOString(),
      });

      return { approvalId: updatedApproval.approvalId, status: updatedApproval.status };
    },

    async listPendingApprovals() {
      const user = await resolveUser(context);
      requireRole(user.role, (r) => ["AMC_MANAGER", "ASSOCIATION_REVIEWER", "PLATFORM_ADMIN"].includes(r), "list pending approvals");
      const result = [];
      for await (const approval of approvals.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (approval.status === "PENDING") {
          const request = await requests.get({ tenantId: user.tenantId, requestId: approval.requestId });
          result.push({ approval, request });
        }
      }
      return result;
    },

    // -------------------------------------------------------------------------
    // Cancellation and escalation
    // -------------------------------------------------------------------------

    async cancelRequest(input: CancelRequestCommand) {
      const user = await resolveUser(context);
      const command = CancelRequestCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      if (user.role === "RESIDENT" && request.submittedByUserId !== user.userId) {
        throw new Error("You can only cancel your own requests");
      }

      const updated = transitionRequest(request, "CANCEL", user.role, now(), {
        closureReason: command.reason ?? "Cancelled by user",
      });
      await requests.put(updated, { ifFieldEquals: { version: request.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "REQUEST_STATUS_CHANGED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: request.submittedForCommunityId,
        payload: { from: request.status, to: "CANCELLED", reason: command.reason ?? "" },
        occurredAt: now().toISOString(),
      });

      return { requestId: updated.requestId, status: updated.status };
    },

    async escalateRequest(input: EscalateRequestCommand) {
      const user = await resolveUser(context);
      const command = EscalateRequestCommandSchema.parse(input);
      const request = await requests.get({ tenantId: user.tenantId, requestId: command.requestId });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      const updated = transitionRequest(request, "ESCALATE", user.role, now(), {
        closureReason: command.reason,
      });
      await requests.put(updated, { ifFieldEquals: { version: request.version } });

      const n = buildNotification({
        tenantId: user.tenantId,
        recipientUserId: request.submittedByUserId,
        templateKey: "ESCALATED",
        language: "en",
        payload: { requestId: request.requestId, reason: command.reason },
        now: now(),
      });
      await notificationsTable.put(attemptDelivery(n, now()));

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "ESCALATION_CREATED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "REQUEST",
        subjectId: request.requestId,
        communityId: request.submittedForCommunityId,
        payload: { reason: command.reason },
        occurredAt: now().toISOString(),
      });

      return { requestId: updated.requestId, status: updated.status };
    },

    // -------------------------------------------------------------------------
    // Reassignment
    // -------------------------------------------------------------------------

    async reassign(params: { idempotencyKey: string; requestId: string; toWorkerId?: string; toProviderId?: string; reason: string }) {
      const user = await resolveUser(context);
      requireRole(user.role, canAssignWork, "reassign work");
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(params.requestId) });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);

      // Cancel any active assignments
      for await (const a of assignments.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (a.requestId === params.requestId && a.status === "OFFERED") {
          const cancelled = { ...a, status: "CANCELLED" as const, version: a.version + 1 };
          await assignments.put(cancelled, { ifFieldEquals: { version: a.version } });
        }
      }

      // Reset request to VALIDATED so it can be re-offered
      const ts = now().toISOString();
      const resetRequest: MaintenanceRequest = {
        ...request,
        status: "VALIDATED",
        assignedWorkerId: undefined,
        assignedProviderId: undefined,
        updatedAt: ts,
        version: request.version + 1,
      };
      await requests.put(resetRequest, { ifFieldEquals: { version: request.version } });

      // Issue new assignment
      if (params.toWorkerId) {
        const worker = await workersTable.get({ tenantId: user.tenantId, workerId: params.toWorkerId });
        if (!worker) throw new Error("Worker not found");
        const { assignment, updatedRequest: r2 } = buildWorkerAssignment({
          tenantId: user.tenantId,
          actorRole: user.role,
          command: { idempotencyKey: params.idempotencyKey, requestId: params.requestId, workerId: params.toWorkerId },
          worker,
          request: resetRequest,
          now: now(),
        });
        await assignments.put(assignment, { ifNotExists: true });
        await requests.put(r2, { ifFieldEquals: { version: resetRequest.version } });
        return { assignmentId: assignment.assignmentId, requestStatus: r2.status };
      }

      if (params.toProviderId) {
        const provider = await providers.get({ tenantId: user.tenantId, providerId: params.toProviderId });
        if (!provider) throw new Error("Provider not found");
        const { assignment, updatedRequest: r2 } = buildProviderAssignment({
          tenantId: user.tenantId,
          actorRole: user.role,
          command: { idempotencyKey: params.idempotencyKey, requestId: params.requestId, providerId: params.toProviderId },
          provider,
          request: resetRequest,
          now: now(),
        });
        await assignments.put(assignment, { ifNotExists: true });
        await requests.put(r2, { ifFieldEquals: { version: resetRequest.version } });
        return { assignmentId: assignment.assignmentId, requestStatus: r2.status };
      }

      throw new Error("Either toWorkerId or toProviderId must be provided");
    },

    // -------------------------------------------------------------------------
    // Provider management
    // -------------------------------------------------------------------------

    async contributeProvider(input: ContributeProviderCommand) {
      const user = await resolveUser(context);
      const command = ContributeProviderCommandSchema.parse(input);
      for (const communityId of command.authorizedCommunityIds) await requireCommunity(user, communityId);
      const provider = buildPendingProvider({
        tenantId: user.tenantId,
        actorUserId: user.userId,
        actorRole: user.role,
        command,
        now: now(),
      });
      await providers.put(provider, { ifNotExists: true });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "PROVIDER_CONTRIBUTED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "PROVIDER",
        subjectId: provider.providerId,
        communityId: command.authorizedCommunityIds[0],
        payload: { name: provider.name, status: provider.status },
        occurredAt: now().toISOString(),
      });

      return { providerId: provider.providerId, status: provider.status };
    },

    async reviewProvider(input: ReviewProviderCommand) {
      const user = await resolveUser(context);
      const command = ReviewProviderCommandSchema.parse(input);
      const provider = await providers.get({ tenantId: user.tenantId, providerId: command.providerId });
      if (!provider) throw new Error("Provider not found");
      for (const communityId of provider.authorizedCommunityIds) await requireCommunity(user, communityId);
      const updated = applyProviderReview({ provider, actorUserId: user.userId, actorRole: user.role, command, now: now() });
      await providers.put(updated, { ifFieldEquals: { version: provider.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: command.decision === "APPROVE" ? "PROVIDER_VERIFIED" : "PROVIDER_REJECTED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "PROVIDER",
        subjectId: provider.providerId,
        communityId: provider.authorizedCommunityIds[0],
        payload: { decision: command.decision, providerId: provider.providerId },
        occurredAt: now().toISOString(),
      });

      return { providerId: updated.providerId, status: updated.status };
    },

    async listEligibleProviders(communityId: string, category: string) {
      const user = await resolveUser(context);
      await requireCommunity(user, IdSchema.parse(communityId));
      const serviceCategory = ServiceCategorySchema.parse(category);
      if (!["RESIDENT", "AMC_MANAGER", "PLATFORM_ADMIN", "ASSOCIATION_REVIEWER"].includes(user.role)) {
        throw new Error("Provider access denied");
      }
      const allProviders: import("../domain/schemas.js").ServiceProvider[] = [];
      for await (const p of providers.query({ where: { tenantId: { equals: user.tenantId } } })) {
        allProviders.push(p);
      }
      const fakeRequest = {
        tenantId: user.tenantId,
        requestId: "routing-query",
        type: "MAINTENANCE" as const,
        category: serviceCategory,
        status: "VALIDATED" as const,
        submittedByUserId: user.userId,
        submittedForCommunityId: communityId,
        location: { communityId },
        originalMessage: "",
        originalLanguage: "en" as const,
        urgency: "NORMAL" as const,
        requiresHumanReview: false,
        missingFields: [],
        offerCount: 0,
        createdAt: now().toISOString(),
        updatedAt: now().toISOString(),
        version: 0,
      };
      return findEligibleProviders({ request: fakeRequest, providers: allProviders, now: now() });
    },

    async autoRouteRequest(requestId: string) {
      const user = await resolveUser(context);
      requireRole(user.role, canAssignWork, "auto-route a request");
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);
      if (!["VALIDATED", "REOPENED"].includes(request.status)) {
        throw new Error(`Cannot route request in status ${request.status}`);
      }

      const allWorkers: import("../domain/schemas.js").Worker[] = [];
      for await (const w of workersTable.query({ where: { tenantId: { equals: user.tenantId } } })) allWorkers.push(w);

      const allProviders: import("../domain/schemas.js").ServiceProvider[] = [];
      for await (const p of providers.query({ where: { tenantId: { equals: user.tenantId } } })) allProviders.push(p);

      // Find already-rejected worker/provider IDs for this request
      const excludeWorkerIds: string[] = [];
      const excludeProviderIds: string[] = [];
      for await (const a of assignments.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (a.requestId !== requestId) continue;
        if (a.status === "REJECTED" || a.status === "TIMED_OUT") {
          if (a.workerId) excludeWorkerIds.push(a.workerId);
          if (a.providerId) excludeProviderIds.push(a.providerId);
        }
      }

      const candidate = selectBestCandidate({
        request,
        workers: allWorkers,
        providers: allProviders,
        now: now(),
        excludeWorkerIds,
        excludeProviderIds,
      });

      if (!candidate) {
        // No candidate → mark UNFULFILLED
        const updated = transitionRequest(request, "NO_ACCEPTANCE", user.role, now());
        await requests.put(updated, { ifFieldEquals: { version: request.version } });
        return { routed: false, reason: "No eligible workers or providers available" };
      }

      if (candidate.kind === "WORKER") {
        const result = await this.assignWorker({
          idempotencyKey: uuidv4(),
          requestId,
          workerId: candidate.worker.workerId,
        });
        return { routed: true, kind: "WORKER", workerId: candidate.worker.workerId, ...result };
      } else {
        const result = await this.assignProvider({
          idempotencyKey: uuidv4(),
          requestId,
          providerId: candidate.provider.providerId,
        });
        return { routed: true, kind: "PROVIDER", providerId: candidate.provider.providerId, ...result };
      }
    },

    // -------------------------------------------------------------------------
    // Gate passes
    // -------------------------------------------------------------------------

    async createGatePass(input: CreateGatePassCommand) {
      const user = await resolveUser(context);
      const command = CreateGatePassCommandSchema.parse(input);
      await requireCommunity(user, command.communityId);

      const pass = buildGatePass({
        tenantId: user.tenantId,
        actorUserId: user.userId,
        actorRole: user.role,
        command,
        now: now(),
      });
      await gatePasses.put(pass, { ifNotExists: true });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "GATE_PASS_CREATED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "GATE_PASS",
        subjectId: pass.passId,
        communityId: command.communityId,
        payload: { type: pass.type, unit: pass.unitBeingVisited },
        occurredAt: now().toISOString(),
      });

      // Notify guard (in local mode, log)
      const n = buildNotification({
        tenantId: user.tenantId,
        recipientUserId: "user-guard-001",
        templateKey: "GATE_PASS_CREATED",
        language: "kn",
        payload: {
          passId: pass.passId,
          visitorName: pass.visitorName ?? "Visitor",
          unit: pass.unitBeingVisited,
          validUntil: pass.validUntil,
        },
        now: now(),
      });
      await notificationsTable.put(attemptDelivery(n, now()));

      return { passId: pass.passId };
    },

    async revokeGatePass(input: RevokeGatePassCommand) {
      const user = await resolveUser(context);
      const command = RevokeGatePassCommandSchema.parse(input);
      const pass = await gatePasses.get({ tenantId: user.tenantId, passId: command.passId });
      if (!pass) throw new Error("Gate pass not found");

      const updated = revokeGatePass({ pass, actorUserId: user.userId, actorRole: user.role, command, now: now() });
      await gatePasses.put(updated, { ifFieldEquals: { version: pass.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "GATE_PASS_REVOKED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "GATE_PASS",
        subjectId: pass.passId,
        communityId: pass.communityId,
        payload: {},
        occurredAt: now().toISOString(),
      });

      return { passId: updated.passId, revokedAt: updated.revokedAt };
    },

    async recordGateEntry(input: RecordGateEntryCommand) {
      const user = await resolveUser(context);
      const command = RecordGateEntryCommandSchema.parse(input);
      const pass = await gatePasses.get({ tenantId: user.tenantId, passId: command.passId });
      if (!pass) throw new Error("Gate pass not found");

      const updated = recordGateAction({ pass, actorUserId: user.userId, actorRole: user.role, command, now: now() });
      await gatePasses.put(updated, { ifFieldEquals: { version: pass.version } });

      await auditEvents.put({
        tenantId: user.tenantId,
        eventId: uuidv4(),
        eventType: "GATE_PASS_ENTRY_RECORDED",
        actorUserId: user.userId,
        actorRole: user.role,
        subjectType: "GATE_PASS",
        subjectId: pass.passId,
        communityId: pass.communityId,
        payload: { action: command.action },
        occurredAt: now().toISOString(),
      });

      return { passId: updated.passId, action: command.action };
    },

    async listGatePasses(communityId: string) {
      const user = await resolveUser(context);
      await requireCommunity(user, IdSchema.parse(communityId));
      const result = [];
      for await (const pass of gatePasses.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (pass.communityId === communityId) result.push(pass);
      }
      return result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    },

    // -------------------------------------------------------------------------
    // Digest generation
    // -------------------------------------------------------------------------

    async generateDigest(communityId: string, periodDays = 7) {
      const user = await resolveUser(context);
      requireRole(user.role, canGenerateDigest, "generate a digest");
      await requireCommunity(user, IdSchema.parse(communityId));

      const periodEnd = now();
      const periodStart = new Date(periodEnd.getTime() - periodDays * 24 * 60 * 60 * 1000);

      const allRequests: MaintenanceRequest[] = [];
      for await (const r of requests.query({ where: { tenantId: { equals: user.tenantId } } })) {
        allRequests.push(r);
      }

      const digest = buildDigest({
        tenantId: user.tenantId,
        communityId,
        actorUserId: user.userId,
        actorRole: user.role,
        requests: allRequests,
        periodStart,
        periodEnd,
        now: now(),
      });

      await digestsTable.put(digest);
      return digest;
    },

    async listDigests(communityId: string) {
      const user = await resolveUser(context);
      requireRole(user.role, canGenerateDigest, "list digests");
      await requireCommunity(user, IdSchema.parse(communityId));
      const result = [];
      for await (const d of digestsTable.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (d.communityId === communityId) result.push(d);
      }
      return result.sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime());
    },

    // -------------------------------------------------------------------------
    // Audit log
    // -------------------------------------------------------------------------

    async getAuditLog(subjectId: string) {
      const user = await resolveUser(context);
      requireRole(user.role, (r) => ["AMC_MANAGER", "ASSOCIATION_REVIEWER", "PLATFORM_ADMIN"].includes(r), "view audit log");
      const result = [];
      for await (const event of auditEvents.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (event.subjectId === subjectId) result.push(event);
      }
      return result.sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
    },

    // -------------------------------------------------------------------------
    // Agent coordinator turn
    // -------------------------------------------------------------------------

    async processAgentMessage(params: {
      sessionId: string;
      inputText: string;
      inputLanguage: "en" | "kn" | "hi";
      requestId?: string;
      communityId: string;
    }) {
      const user = await resolveUser(context);
      const existingRequest = params.requestId
        ? await requests.get({ tenantId: user.tenantId, requestId: params.requestId })
        : undefined;

      const input: CoordinatorInput = {
        tenantId: user.tenantId,
        sessionId: params.sessionId,
        actor: user,
        inputText: params.inputText,
        inputLanguage: params.inputLanguage,
        existingRequest: existingRequest ?? undefined,
        communityId: params.communityId,
      };

      const output = processAgentTurn(input);

      // Persist the turn (agent never persists directly — we do it here)
      await agentTurnsTable.put(output.turn);

      return {
        turnId: output.turn.turnId,
        responseText: output.turn.responseText,
        responseLanguage: output.turn.responseLanguage,
        detectedIntent: output.turn.detectedIntent,
        missingFields: output.missingFields.map((f) => ({
          field: f.field,
          question: f[`question${params.inputLanguage.charAt(0).toUpperCase() + params.inputLanguage.slice(1)}` as keyof typeof f] as string,
        })),
        proposedCommand: output.proposedCommand,
        proposedPayload: output.proposedPayload,
        requiresHumanApproval: output.requiresHumanApproval,
        readyToExecute: output.readyToExecute,
        safetyKeywordsDetected: output.safetyKeywordsDetected,
      };
    },
  };
}

// Helper: get a user by userId without going through auth session
async function usersTable_get(tenantId: string, userId: string) {
  try {
    const { usersTable } = await import("../adapters/blocks/resources.js");
    return await usersTable.get({ tenantId, userId });
  } catch {
    return null;
  }
}
