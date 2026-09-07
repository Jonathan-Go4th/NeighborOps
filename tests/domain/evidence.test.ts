import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildEvidenceRecord, EvidenceError } from "../../src/application/evidence.js";
import { AuthorizationError } from "../../src/domain/authorization.js";
import { SubmitEvidenceCommandSchema } from "../../src/domain/schemas.js";
import type { MaintenanceRequest } from "../../src/domain/schemas.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");
const TENANT = "tenant-amc-001";

const inProgressRequest: MaintenanceRequest = {
  tenantId: TENANT,
  requestId: "req-ev-001",
  type: "MAINTENANCE",
  category: "PLUMBING",
  status: "IN_PROGRESS",
  submittedByUserId: "user-resident-001",
  submittedForCommunityId: "community-maple-heights",
  location: { communityId: "community-maple-heights" },
  originalMessage: "Pipe leak",
  originalLanguage: "en",
  urgency: "NORMAL",
  requiresHumanReview: false,
  missingFields: [],
  offerCount: 1,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  version: 3,
};

const validCommand = {
  idempotencyKey: "ev-001",
  requestId: "req-ev-001",
  type: "PHOTO" as const,
  storageKey: "evidence/req-ev-001/photo-001.jpg",
  contentType: "image/jpeg",
  fileSizeBytes: 512_000,
  description: "Photo of fixed pipe",
};

describe("buildEvidenceRecord", () => {
  test("worker can submit evidence — request moves to EVIDENCE_SUBMITTED", () => {
    const { evidenceRecord, updatedRequest } = buildEvidenceRecord({
      tenantId: TENANT,
      actorUserId: "user-worker-001",
      actorRole: "WORKER",
      command: validCommand,
      request: inProgressRequest,
      now: NOW,
    });
    assert.equal(updatedRequest.status, "EVIDENCE_SUBMITTED");
    assert.ok(updatedRequest.completedAt);
    assert.equal(updatedRequest.version, 4);
    assert.equal(evidenceRecord.type, "PHOTO");
    assert.equal(evidenceRecord.storageKey, validCommand.storageKey);
    assert.equal(evidenceRecord.uploadedByUserId, "user-worker-001");
    assert.equal(evidenceRecord.requestId, "req-ev-001");
  });

  test("RESIDENT cannot submit evidence", () => {
    assert.throws(
      () => buildEvidenceRecord({
        tenantId: TENANT,
        actorUserId: "user-resident-001",
        actorRole: "RESIDENT",
        command: validCommand,
        request: inProgressRequest,
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("evidence cannot be submitted for non-IN_PROGRESS request", () => {
    const assignedRequest = { ...inProgressRequest, status: "ASSIGNED" as const };
    assert.throws(
      () => buildEvidenceRecord({
        tenantId: TENANT,
        actorUserId: "user-worker-001",
        actorRole: "WORKER",
        command: validCommand,
        request: assignedRequest,
        now: NOW,
      }),
      EvidenceError,
    );
  });

  test("file size limit enforced by schema", () => {
    const result = SubmitEvidenceCommandSchema.safeParse({
      ...validCommand,
      fileSizeBytes: 100_000_000, // 100MB — over 50MB limit
    });
    assert.equal(result.success, false);
  });
});
