/**
 * Assignment service — offer, accept, reject, timeout, reassign.
 *
 * Rules:
 * - Only one OFFERED assignment per request at a time (no-double-claim).
 * - Acceptance uses optimistic concurrency (ifFieldEquals version).
 * - Rejection or timeout cancels the current assignment; the caller should
 *   re-offer or move the request to UNFULFILLED.
 */

import { v4 as uuidv4 } from "uuid";
import {
  type Assignment,
  type AssignWorkerCommand,
  type AssignProviderCommand,
  type RespondToAssignmentCommand,
  type MaintenanceRequest,
  type Worker,
  type ServiceProvider,
  type Role,
  AssignWorkerCommandSchema,
  AssignProviderCommandSchema,
  RespondToAssignmentCommandSchema,
} from "../domain/schemas.js";
import {
  requireRole,
  canAssignWork,
  canRespondToAssignment,
} from "../domain/authorization.js";
import { applyEvent, type RequestEvent } from "../domain/state-machine.js";

export class AssignmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssignmentError";
  }
}

/** Timeout for accepting/rejecting an assignment offer: 4 hours */
export const ASSIGNMENT_TIMEOUT_MS = 4 * 60 * 60 * 1000;

/**
 * Create an assignment offer to a worker.
 * Caller is responsible for verifying no other OFFERED assignment exists for
 * the same request before calling this function.
 */
export function buildWorkerAssignment(params: {
  tenantId: string;
  actorRole: Role;
  command: AssignWorkerCommand;
  worker: Worker;
  request: MaintenanceRequest;
  now: Date;
}): { assignment: Assignment; updatedRequest: MaintenanceRequest } {
  const { tenantId, actorRole, command, worker, request, now } = params;
  AssignWorkerCommandSchema.parse(command);
  requireRole(actorRole, canAssignWork, "assign work to a worker");

  if (!worker.active) throw new AssignmentError("Worker is not active");
  if (!worker.skills.includes(request.category!)) {
    throw new AssignmentError(
      `Worker skill set [${worker.skills}] does not include ${request.category}`,
    );
  }
  if (!worker.authorizedCommunityIds.includes(request.submittedForCommunityId)) {
    throw new AssignmentError("Worker is not authorized for this community");
  }

  const ts = now.toISOString();
  const timeoutAt = new Date(now.getTime() + ASSIGNMENT_TIMEOUT_MS).toISOString();

  const assignment: Assignment = {
    tenantId,
    assignmentId: uuidv4(),
    requestId: request.requestId,
    workerId: worker.workerId,
    status: "OFFERED",
    offeredAt: ts,
    timeoutAt,
    idempotencyKey: command.idempotencyKey,
    version: 0,
  };

  // Transition request → OFFERED and stamp the worker
  const nextStatus = applyEvent(request.status, "OFFER");
  const updatedRequest: MaintenanceRequest = {
    ...request,
    status: nextStatus,
    assignedWorkerId: worker.workerId,
    offerCount: (request.offerCount ?? 0) + 1,
    lastOfferedAt: ts,
    updatedAt: ts,
    version: request.version + 1,
  };

  return { assignment, updatedRequest };
}

/**
 * Create an assignment offer to an external provider.
 */
export function buildProviderAssignment(params: {
  tenantId: string;
  actorRole: Role;
  command: AssignProviderCommand;
  provider: ServiceProvider;
  request: MaintenanceRequest;
  now: Date;
}): { assignment: Assignment; updatedRequest: MaintenanceRequest } {
  const { tenantId, actorRole, command, provider, request, now } = params;
  AssignProviderCommandSchema.parse(command);
  requireRole(actorRole, canAssignWork, "assign work to a provider");

  if (provider.status !== "APPROVED") {
    throw new AssignmentError(`Provider ${provider.providerId} is not APPROVED`);
  }
  if (!provider.whatsappConsent) {
    throw new AssignmentError(`Provider ${provider.providerId} has not given WhatsApp consent`);
  }
  if (!provider.authorizedCommunityIds.includes(request.submittedForCommunityId)) {
    throw new AssignmentError("Provider is not authorized for this community");
  }
  if (!provider.serviceCategories.includes(request.category!)) {
    throw new AssignmentError(
      `Provider categories [${provider.serviceCategories}] do not include ${request.category}`,
    );
  }

  const ts = now.toISOString();
  const timeoutAt = new Date(now.getTime() + ASSIGNMENT_TIMEOUT_MS).toISOString();

  const assignment: Assignment = {
    tenantId,
    assignmentId: uuidv4(),
    requestId: request.requestId,
    providerId: provider.providerId,
    status: "OFFERED",
    offeredAt: ts,
    timeoutAt,
    idempotencyKey: command.idempotencyKey,
    version: 0,
  };

  const nextStatus = applyEvent(request.status, "OFFER");
  const updatedRequest: MaintenanceRequest = {
    ...request,
    status: nextStatus,
    assignedProviderId: provider.providerId,
    offerCount: (request.offerCount ?? 0) + 1,
    lastOfferedAt: ts,
    updatedAt: ts,
    version: request.version + 1,
  };

  return { assignment, updatedRequest };
}

/**
 * Accept or reject an assignment.
 * Returns updated assignment and the request event to apply.
 */
export function applyAssignmentResponse(params: {
  assignment: Assignment;
  actorRole: Role;
  command: RespondToAssignmentCommand;
  now: Date;
}): { updatedAssignment: Assignment; requestEvent: RequestEvent } {
  const { assignment, actorRole, command, now } = params;
  RespondToAssignmentCommandSchema.parse(command);
  requireRole(actorRole, canRespondToAssignment, "respond to assignment");

  if (assignment.status !== "OFFERED") {
    throw new AssignmentError(
      `Assignment ${assignment.assignmentId} is ${assignment.status}, cannot respond`,
    );
  }
  if (new Date(assignment.timeoutAt) < now) {
    throw new AssignmentError(`Assignment ${assignment.assignmentId} has timed out`);
  }

  const ts = now.toISOString();

  if (command.response === "ACCEPT") {
    return {
      updatedAssignment: {
        ...assignment,
        status: "ACCEPTED",
        respondedAt: ts,
        version: assignment.version + 1,
      },
      requestEvent: "ACCEPT",
    };
  } else {
    return {
      updatedAssignment: {
        ...assignment,
        status: "REJECTED",
        respondedAt: ts,
        version: assignment.version + 1,
      },
      requestEvent: "OFFER", // request stays OFFERED so next worker can be tried
    };
  }
}

/**
 * Time out an assignment that was not responded to.
 */
export function timeoutAssignment(params: {
  assignment: Assignment;
  now: Date;
}): { updatedAssignment: Assignment; requestEvent: "NO_ACCEPTANCE" | "OFFER" } {
  const { assignment, now } = params;
  if (assignment.status !== "OFFERED") {
    throw new AssignmentError(`Cannot time out assignment in state ${assignment.status}`);
  }
  if (new Date(assignment.timeoutAt) >= now) {
    throw new AssignmentError("Assignment has not yet timed out");
  }
  return {
    updatedAssignment: {
      ...assignment,
      status: "TIMED_OUT",
      version: assignment.version + 1,
    },
    requestEvent: "NO_ACCEPTANCE",
  };
}
