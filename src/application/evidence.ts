/**
 * Evidence service — record submission of completion evidence.
 * Actual file bytes are stored via the evidence adapter; this module
 * only builds the metadata record.
 */

import { v4 as uuidv4 } from "uuid";
import {
  type Evidence,
  type MaintenanceRequest,
  type Role,
  type SubmitEvidenceCommand,
  SubmitEvidenceCommandSchema,
} from "../domain/schemas.js";
import { requireRole, canSubmitEvidence } from "../domain/authorization.js";
import { applyEvent } from "../domain/state-machine.js";

export class EvidenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvidenceError";
  }
}

export function buildEvidenceRecord(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: Role;
  command: SubmitEvidenceCommand;
  request: MaintenanceRequest;
  now: Date;
}): { evidenceRecord: Evidence; updatedRequest: MaintenanceRequest } {
  const { tenantId, actorUserId, actorRole, command, request, now } = params;
  SubmitEvidenceCommandSchema.parse(command);
  requireRole(actorRole, canSubmitEvidence, "submit evidence");

  if (request.status !== "IN_PROGRESS") {
    throw new EvidenceError(
      `Evidence can only be submitted for IN_PROGRESS requests (current: ${request.status})`,
    );
  }

  const ts = now.toISOString();

  const evidenceRecord: Evidence = {
    tenantId,
    evidenceId: uuidv4(),
    requestId: request.requestId,
    uploadedByUserId: actorUserId,
    type: command.type,
    storageKey: command.storageKey,
    contentType: command.contentType,
    fileSizeBytes: command.fileSizeBytes,
    checksum: command.checksum,
    description: command.description,
    uploadedAt: ts,
  };

  const nextStatus = applyEvent(request.status, "SUBMIT_EVIDENCE");
  const updatedRequest: MaintenanceRequest = {
    ...request,
    status: nextStatus,
    completedAt: ts,
    updatedAt: ts,
    version: request.version + 1,
  };

  return { evidenceRecord, updatedRequest };
}
