import { v4 as uuidv4 } from "uuid";
import {
  CreateRequestCommandSchema,
  type CreateRequestCommand,
  type MaintenanceRequest,
  type Role,
} from "../domain/schemas.js";
import {
  requireRole,
  canSubmitRequest,
  canCancelRequest,
  canEscalateRequest,
} from "../domain/authorization.js";
import { applyEvent, type RequestEvent } from "../domain/state-machine.js";

export class RequestBusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RequestBusinessError";
  }
}

export function buildNewRequest(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: Role;
  communityId: string;
  command: CreateRequestCommand;
  now: Date;
}): MaintenanceRequest {
  const { tenantId, actorUserId, actorRole, communityId, command, now } = params;
  CreateRequestCommandSchema.parse(command);
  requireRole(actorRole, canSubmitRequest, "submit a request");
  const ts = now.toISOString();
  return {
    tenantId,
    requestId: uuidv4(),
    type: command.type,
    category: command.category,
    status: "SUBMITTED",
    submittedByUserId: actorUserId,
    submittedForCommunityId: communityId,
    location: command.location,
    originalMessage: command.originalMessage,
    originalLanguage: command.originalLanguage,
    urgency: command.urgency,
    preferredProviderId: command.preferredProviderId,
    requiresHumanReview: false,
    missingFields: [],
    offerCount: 0,
    createdAt: ts,
    updatedAt: ts,
    version: 0,
  };
}

export function transitionRequest(
  request: MaintenanceRequest,
  event: RequestEvent,
  actorRole: Role,
  now: Date,
  extras?: {
    closureReason?: string;
    reviewReason?: string;
  },
): MaintenanceRequest {
  if (event === "CANCEL") requireRole(actorRole, canCancelRequest, "cancel a request");
  if (event === "ESCALATE") requireRole(actorRole, canEscalateRequest, "escalate a request");
  const nextStatus = applyEvent(request.status, event);
  const ts = now.toISOString();
  const patch: Partial<MaintenanceRequest> = {
    status: nextStatus,
    updatedAt: ts,
    version: request.version + 1,
  };
  if (event === "ACCEPT") patch.acceptedAt = ts;
  if (event === "BEGIN_WORK") patch.startedAt = ts;
  if (event === "SUBMIT_EVIDENCE") patch.completedAt = ts;
  if (event === "RESIDENT_CONFIRMS") patch.resolvedAt = ts;
  if (event === "EXPIRE") {
    patch.closedAt = ts;
    patch.closureReason = extras?.closureReason ?? "Expired — No Provider Found";
  }
  if (event === "CANCEL") {
    patch.closedAt = ts;
    patch.closureReason = extras?.closureReason ?? "Cancelled";
  }
  if (event === "ESCALATE") {
    patch.closedAt = ts;
    patch.closureReason = extras?.closureReason ?? "Escalated";
  }
  if (event === "REJECT") {
    patch.closedAt = ts;
    patch.closureReason = extras?.closureReason ?? "Rejected";
  }
  if (event === "REQUEST_APPROVAL") {
    patch.requiresHumanReview = true;
    patch.reviewReason = extras?.reviewReason;
  }
  if (event === "OFFER") {
    patch.offerCount = (request.offerCount ?? 0) + 1;
    patch.lastOfferedAt = ts;
  }
  return { ...request, ...patch };
}
