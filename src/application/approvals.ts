/**
 * Approval service — request human approval and decide.
 *
 * Business rules:
 * - Amounts ≥ APPROVAL_THRESHOLD_RUPEES require human approval.
 * - Only AMC_MANAGER, ASSOCIATION_REVIEWER or PLATFORM_ADMIN may decide.
 * - Rejected approval escalates the request.
 */

import { v4 as uuidv4 } from "uuid";
import {
  type Approval,
  type MaintenanceRequest,
  type Role,
  type RequestApprovalCommand,
  type DecideApprovalCommand,
  RequestApprovalCommandSchema,
  DecideApprovalCommandSchema,
} from "../domain/schemas.js";
import {
  requireRole,
  canRequestApproval,
  canDecideApproval,
} from "../domain/authorization.js";
import { applyEvent } from "../domain/state-machine.js";

export class ApprovalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalError";
  }
}

/** Expense amounts at or above this threshold require human approval */
export const APPROVAL_THRESHOLD_RUPEES = 4000;

export function buildApprovalRequest(params: {
  tenantId: string;
  actorRole: Role;
  command: RequestApprovalCommand;
  request: MaintenanceRequest;
  now: Date;
}): { approval: Approval; updatedRequest: MaintenanceRequest } {
  const { tenantId, actorRole, command, request, now } = params;
  RequestApprovalCommandSchema.parse(command);
  requireRole(actorRole, canRequestApproval, "request approval");

  const ts = now.toISOString();

  const approval: Approval = {
    tenantId,
    approvalId: uuidv4(),
    requestId: request.requestId,
    requestVersion: request.version,
    reason: command.reason,
    amountInRupees: command.amountInRupees,
    authorizedApproverRole: "AMC_MANAGER",
    status: "PENDING",
    idempotencyKey: command.idempotencyKey,
    createdAt: ts,
    version: 0,
  };

  const nextStatus = applyEvent(request.status, "REQUEST_APPROVAL");
  const updatedRequest: MaintenanceRequest = {
    ...request,
    status: nextStatus,
    requiresHumanReview: true,
    reviewReason: command.reason,
    updatedAt: ts,
    version: request.version + 1,
  };

  return { approval, updatedRequest };
}

export function applyApprovalDecision(params: {
  approval: Approval;
  request: MaintenanceRequest;
  actorUserId: string;
  actorRole: Role;
  command: DecideApprovalCommand;
  now: Date;
}): { updatedApproval: Approval; updatedRequest: MaintenanceRequest } {
  const { approval, request, actorUserId, actorRole, command, now } = params;
  DecideApprovalCommandSchema.parse(command);
  requireRole(actorRole, canDecideApproval, "decide on an approval");

  if (approval.status !== "PENDING") {
    throw new ApprovalError(
      `Approval ${approval.approvalId} is already ${approval.status}`,
    );
  }

  const ts = now.toISOString();

  const updatedApproval: Approval = {
    ...approval,
    status: command.decision === "APPROVE" ? "APPROVED" : "REJECTED",
    approverUserId: actorUserId,
    decidedAt: ts,
    approverNotes: command.notes,
    version: approval.version + 1,
  };

  const event = command.decision === "APPROVE" ? "APPROVAL_GRANTED" : "APPROVAL_REJECTED";
  const nextStatus = applyEvent(request.status, event);

  const updatedRequest: MaintenanceRequest = {
    ...request,
    status: nextStatus,
    requiresHumanReview: command.decision !== "APPROVE",
    updatedAt: ts,
    version: request.version + 1,
  };

  return { updatedApproval, updatedRequest };
}
