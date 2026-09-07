/**
 * Gate-pass service — create, revoke, record entry/exit.
 */

import { v4 as uuidv4 } from "uuid";
import {
  type GatePass,
  type Role,
  type CreateGatePassCommand,
  type RevokeGatePassCommand,
  type RecordGateEntryCommand,
  CreateGatePassCommandSchema,
  RevokeGatePassCommandSchema,
  RecordGateEntryCommandSchema,
} from "../domain/schemas.js";
import {
  requireRole,
  canCreateGatePass,
  canRevokeGatePass,
  canRecordGateEntry,
} from "../domain/authorization.js";

export class GatePassError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatePassError";
  }
}

export function buildGatePass(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: Role;
  command: CreateGatePassCommand;
  now: Date;
}): GatePass {
  const { tenantId, actorUserId, actorRole, command, now } = params;
  CreateGatePassCommandSchema.parse(command);
  requireRole(actorRole, canCreateGatePass, "create a gate pass");

  const validFrom = new Date(command.validFrom);
  const validUntil = new Date(command.validUntil);
  if (validUntil <= validFrom) {
    throw new GatePassError("validUntil must be after validFrom");
  }
  if (validUntil <= now) {
    throw new GatePassError("Gate pass validity period is already expired");
  }

  const ts = now.toISOString();
  return {
    tenantId,
    passId: uuidv4(),
    communityId: command.communityId,
    issuedByUserId: actorUserId,
    requestId: command.requestId,
    type: command.type,
    visitorName: command.visitorName,
    visitorPhone: command.visitorPhone,
    vehicleNumber: command.vehicleNumber,
    purposeDescription: command.purposeDescription,
    unitBeingVisited: command.unitBeingVisited,
    validFrom: command.validFrom,
    validUntil: command.validUntil,
    singleEntry: command.singleEntry,
    idempotencyKey: command.idempotencyKey,
    createdAt: ts,
    version: 0,
  };
}

export function revokeGatePass(params: {
  pass: GatePass;
  actorUserId: string;
  actorRole: Role;
  command: RevokeGatePassCommand;
  now: Date;
}): GatePass {
  const { pass, actorUserId, actorRole, now } = params;
  RevokeGatePassCommandSchema.parse(params.command);
  requireRole(actorRole, canRevokeGatePass, "revoke a gate pass");

  if (pass.revokedAt) {
    throw new GatePassError(`Gate pass ${pass.passId} is already revoked`);
  }

  return {
    ...pass,
    revokedAt: now.toISOString(),
    revokedByUserId: actorUserId,
    version: pass.version + 1,
  };
}

export function recordGateAction(params: {
  pass: GatePass;
  actorUserId: string;
  actorRole: Role;
  command: RecordGateEntryCommand;
  now: Date;
}): GatePass {
  const { pass, actorUserId, actorRole, command, now } = params;
  RecordGateEntryCommandSchema.parse(command);
  requireRole(actorRole, canRecordGateEntry, "record gate entry");

  const ts = now.toISOString();

  if (pass.revokedAt) {
    throw new GatePassError(`Gate pass ${pass.passId} has been revoked`);
  }
  if (new Date(pass.validUntil) < now) {
    throw new GatePassError(`Gate pass ${pass.passId} has expired`);
  }
  if (new Date(pass.validFrom) > now) {
    throw new GatePassError(`Gate pass ${pass.passId} is not yet valid`);
  }
  if (command.action === "ENTRY" && pass.singleEntry && pass.entryRecordedAt) {
    throw new GatePassError(`Gate pass ${pass.passId} is single-entry and has already been used`);
  }

  const updated: GatePass = { ...pass, guardUserId: actorUserId, version: pass.version + 1 };
  if (command.action === "ENTRY") {
    updated.entryRecordedAt = ts;
  } else {
    updated.exitRecordedAt = ts;
  }
  return updated;
}
