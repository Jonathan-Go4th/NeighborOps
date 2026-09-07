import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  buildApprovalRequest,
  applyApprovalDecision,
  APPROVAL_THRESHOLD_RUPEES,
  ApprovalError,
} from "../../src/application/approvals.js";
import { AuthorizationError } from "../../src/domain/authorization.js";
import type { MaintenanceRequest, Approval } from "../../src/domain/schemas.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");
const TENANT = "tenant-amc-001";

const inProgressRequest: MaintenanceRequest = {
  tenantId: TENANT,
  requestId: "req-appr-001",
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
  version: 2,
};

describe("buildApprovalRequest", () => {
  test("worker can request approval — request moves to APPROVAL_PENDING", () => {
    const { approval, updatedRequest } = buildApprovalRequest({
      tenantId: TENANT,
      actorRole: "WORKER",
      command: {
        idempotencyKey: "appr-001",
        requestId: "req-appr-001",
        reason: "Need to replace pipe fittings",
        amountInRupees: 4500,
      },
      request: inProgressRequest,
      now: NOW,
    });
    assert.equal(updatedRequest.status, "APPROVAL_PENDING");
    assert.equal(updatedRequest.requiresHumanReview, true);
    assert.equal(approval.status, "PENDING");
    assert.equal(approval.amountInRupees, 4500);
  });

  test("APPROVAL_THRESHOLD_RUPEES is 4000", () => {
    assert.equal(APPROVAL_THRESHOLD_RUPEES, 4000);
  });

  test("RESIDENT cannot request approval", () => {
    assert.throws(
      () => buildApprovalRequest({
        tenantId: TENANT,
        actorRole: "RESIDENT",
        command: { idempotencyKey: "appr-002", requestId: "req-appr-001", reason: "test" },
        request: inProgressRequest,
        now: NOW,
      }),
      AuthorizationError,
    );
  });
});

describe("applyApprovalDecision", () => {
  const pendingApproval: Approval = {
    tenantId: TENANT,
    approvalId: "appr-id-001",
    requestId: "req-appr-001",
    requestVersion: 2,
    reason: "Pipe replacement cost ₹4500",
    amountInRupees: 4500,
    authorizedApproverRole: "AMC_MANAGER",
    status: "PENDING",
    idempotencyKey: "appr-001",
    createdAt: NOW.toISOString(),
    version: 0,
  };

  const approvalPendingRequest: MaintenanceRequest = {
    ...inProgressRequest,
    status: "APPROVAL_PENDING",
    requiresHumanReview: true,
    version: 3,
  };

  test("AMC_MANAGER can approve — request returns to IN_PROGRESS", () => {
    const { updatedApproval, updatedRequest } = applyApprovalDecision({
      approval: pendingApproval,
      request: approvalPendingRequest,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      command: { idempotencyKey: "dec-001", approvalId: "appr-id-001", decision: "APPROVE", notes: "OK" },
      now: NOW,
    });
    assert.equal(updatedApproval.status, "APPROVED");
    assert.equal(updatedRequest.status, "IN_PROGRESS");
    assert.equal(updatedRequest.requiresHumanReview, false);
    assert.equal(updatedApproval.approverUserId, "user-manager-001");
    assert.ok(updatedApproval.decidedAt);
  });

  test("AMC_MANAGER can reject — request escalates", () => {
    const { updatedApproval, updatedRequest } = applyApprovalDecision({
      approval: pendingApproval,
      request: approvalPendingRequest,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      command: { idempotencyKey: "dec-002", approvalId: "appr-id-001", decision: "REJECT", notes: "Over budget" },
      now: NOW,
    });
    assert.equal(updatedApproval.status, "REJECTED");
    assert.equal(updatedRequest.status, "ESCALATED");
  });

  test("WORKER cannot decide an approval", () => {
    assert.throws(
      () => applyApprovalDecision({
        approval: pendingApproval,
        request: approvalPendingRequest,
        actorUserId: "user-worker-001",
        actorRole: "WORKER",
        command: { idempotencyKey: "dec-003", approvalId: "appr-id-001", decision: "APPROVE" },
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("cannot decide an already-decided approval", () => {
    const approved: Approval = { ...pendingApproval, status: "APPROVED", version: 1 };
    assert.throws(
      () => applyApprovalDecision({
        approval: approved,
        request: approvalPendingRequest,
        actorUserId: "user-manager-001",
        actorRole: "AMC_MANAGER",
        command: { idempotencyKey: "dec-004", approvalId: "appr-id-001", decision: "APPROVE" },
        now: NOW,
      }),
      ApprovalError,
    );
  });
});
