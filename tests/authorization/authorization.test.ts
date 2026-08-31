import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  canSubmitRequest,
  canContributeProvider,
  canReviewProvider,
  canDecideApproval,
  canCreateGatePass,
  canRecordGateEntry,
  canRespondToAssignment,
  isProviderEligibleForRouting,
  requireRole,
  requireSameTenant,
  AuthorizationError,
} from "../../src/domain/authorization.js";
import {
  buildPendingProvider,
  applyProviderReview,
  deactivateProvider,
  ProviderBusinessError,
} from "../../src/application/providers.js";
import {
  buildNewRequest,
  transitionRequest,
} from "../../src/application/requests.js";
import type { ServiceProvider } from "../../src/domain/schemas.js";

const NOW = new Date("2026-08-31T10:00:00.000Z");
const TENANT = "tenant-amc-001";

// ---------------------------------------------------------------------------
// Role permission predicates
// ---------------------------------------------------------------------------

describe("role permissions", () => {
  test("RESIDENT can submit a request", () => {
    assert.equal(canSubmitRequest("RESIDENT"), true);
  });

  test("WORKER cannot submit a request", () => {
    assert.equal(canSubmitRequest("WORKER"), false);
  });

  test("SECURITY_GUARD cannot submit a request", () => {
    assert.equal(canSubmitRequest("SECURITY_GUARD"), false);
  });

  test("RESIDENT can contribute a provider", () => {
    assert.equal(canContributeProvider("RESIDENT"), true);
  });

  test("RESIDENT cannot review/approve a provider", () => {
    assert.equal(canReviewProvider("RESIDENT"), false);
  });

  test("TRUSTED_DELEGATE cannot review/approve a provider", () => {
    assert.equal(canReviewProvider("TRUSTED_DELEGATE"), false);
  });

  test("AMC_MANAGER can review/approve a provider", () => {
    assert.equal(canReviewProvider("AMC_MANAGER"), true);
  });

  test("ASSOCIATION_REVIEWER can review/approve a provider", () => {
    assert.equal(canReviewProvider("ASSOCIATION_REVIEWER"), true);
  });

  test("WORKER cannot review/approve a provider", () => {
    assert.equal(canReviewProvider("WORKER"), false);
  });

  test("WORKER cannot decide an approval", () => {
    assert.equal(canDecideApproval("WORKER"), false);
  });

  test("AMC_MANAGER can decide an approval", () => {
    assert.equal(canDecideApproval("AMC_MANAGER"), true);
  });

  test("SECURITY_GUARD can record gate entry", () => {
    assert.equal(canRecordGateEntry("SECURITY_GUARD"), true);
  });

  test("RESIDENT cannot record gate entry", () => {
    assert.equal(canRecordGateEntry("RESIDENT"), false);
  });

  test("WORKER can respond to assignment", () => {
    assert.equal(canRespondToAssignment("WORKER"), true);
  });

  test("RESIDENT cannot respond to assignment", () => {
    assert.equal(canRespondToAssignment("RESIDENT"), false);
  });
});

// ---------------------------------------------------------------------------
// Provider eligibility for routing
// ---------------------------------------------------------------------------

describe("isProviderEligibleForRouting", () => {
  test("APPROVED + consenting provider is eligible", () => {
    assert.equal(
      isProviderEligibleForRouting({ status: "APPROVED", whatsappConsent: true }),
      true,
    );
  });

  test("PENDING_VERIFICATION provider is NOT eligible", () => {
    assert.equal(
      isProviderEligibleForRouting({ status: "PENDING_VERIFICATION", whatsappConsent: true }),
      false,
    );
  });

  test("APPROVED but no whatsapp consent is NOT eligible", () => {
    assert.equal(
      isProviderEligibleForRouting({ status: "APPROVED", whatsappConsent: false }),
      false,
    );
  });

  test("APPROVED + consenting but temporarily unavailable is NOT eligible", () => {
    assert.equal(
      isProviderEligibleForRouting({
        status: "APPROVED",
        whatsappConsent: true,
        temporarilyUnavailableUntil: "2099-12-31T23:59:59.000Z",
      }),
      false,
    );
  });

  test("APPROVED + consenting with expired unavailability window IS eligible", () => {
    assert.equal(
      isProviderEligibleForRouting({
        status: "APPROVED",
        whatsappConsent: true,
        temporarilyUnavailableUntil: "2020-01-01T00:00:00.000Z",
      }),
      true,
    );
  });

  test("INACTIVE provider is NOT eligible", () => {
    assert.equal(
      isProviderEligibleForRouting({ status: "INACTIVE", whatsappConsent: true }),
      false,
    );
  });
});

// ---------------------------------------------------------------------------
// requireSameTenant (cross-tenant isolation)
// ---------------------------------------------------------------------------

describe("requireSameTenant", () => {
  test("same tenant passes silently", () => {
    assert.doesNotThrow(() => requireSameTenant("t1", "t1", "request"));
  });

  test("different tenants throw AuthorizationError", () => {
    assert.throws(
      () => requireSameTenant("t1", "t2", "request"),
      AuthorizationError,
    );
  });
});

// ---------------------------------------------------------------------------
// Provider contribution and review use cases
// ---------------------------------------------------------------------------

describe("buildPendingProvider", () => {
  const baseCommand = {
    idempotencyKey: "idem-001",
    name: "Ravi Plumber",
    phone: "+91987654",
    serviceCategories: ["PLUMBING"] as const,
    languages: ["kn"] as const,
    serviceArea: "HSR Layout",
    authorizedCommunityIds: ["community-cedar-grove"],
  };

  test("resident can contribute a provider, starts as PENDING_VERIFICATION", () => {
    const provider = buildPendingProvider({
      tenantId: TENANT,
      actorUserId: "user-resident-001",
      actorRole: "RESIDENT",
      command: baseCommand,
      now: NOW,
    });
    assert.equal(provider.status, "PENDING_VERIFICATION");
    assert.equal(provider.whatsappConsent, false);
    assert.equal(provider.source, "COMMUNITY_CONTRIBUTED");
    assert.equal(provider.contributedByUserId, "user-resident-001");
  });

  test("WORKER cannot contribute a provider", () => {
    assert.throws(
      () =>
        buildPendingProvider({
          tenantId: TENANT,
          actorUserId: "user-worker-001",
          actorRole: "WORKER",
          command: baseCommand,
          now: NOW,
        }),
      AuthorizationError,
    );
  });
});

describe("applyProviderReview", () => {
  const pendingProvider: ServiceProvider = {
    tenantId: TENANT,
    providerId: "provider-test-001",
    name: "Ravi Plumber",
    phone: "+91987654",
    serviceCategories: ["PLUMBING"],
    languages: ["kn"],
    serviceArea: "HSR Layout",
    authorizedCommunityIds: ["community-cedar-grove"],
    source: "COMMUNITY_CONTRIBUTED",
    contributedByUserId: "user-resident-002",
    contributedAt: NOW.toISOString(),
    status: "PENDING_VERIFICATION",
    whatsappConsent: false,
    completedJobCount: 0,
    createdAt: NOW.toISOString(),
    version: 0,
  };

  test("AMC_MANAGER can approve a pending provider with consent", () => {
    const reviewed = applyProviderReview({
      provider: pendingProvider,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      command: {
        idempotencyKey: "rev-001",
        providerId: "provider-test-001",
        decision: "APPROVE",
        whatsappConsent: true,
      },
      now: NOW,
    });
    assert.equal(reviewed.status, "APPROVED");
    assert.equal(reviewed.whatsappConsent, true);
    assert.equal(reviewed.version, 1);
  });

  test("AMC_MANAGER can reject a pending provider", () => {
    const reviewed = applyProviderReview({
      provider: pendingProvider,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      command: {
        idempotencyKey: "rev-002",
        providerId: "provider-test-001",
        decision: "REJECT",
        rejectionReason: "Duplicate entry",
      },
      now: NOW,
    });
    assert.equal(reviewed.status, "REJECTED");
    assert.equal(reviewed.rejectionReason, "Duplicate entry");
    assert.equal(reviewed.version, 1);
  });

  test("RESIDENT cannot review a provider — authorization error", () => {
    assert.throws(
      () =>
        applyProviderReview({
          provider: pendingProvider,
          actorUserId: "user-resident-001",
          actorRole: "RESIDENT",
          command: {
            idempotencyKey: "rev-003",
            providerId: "provider-test-001",
            decision: "APPROVE",
          },
          now: NOW,
        }),
      AuthorizationError,
    );
  });

  test("cannot approve a provider that is not PENDING_VERIFICATION", () => {
    const alreadyApproved: ServiceProvider = {
      ...pendingProvider,
      status: "APPROVED",
      version: 1,
    };
    assert.throws(
      () =>
        applyProviderReview({
          provider: alreadyApproved,
          actorUserId: "user-manager-001",
          actorRole: "AMC_MANAGER",
          command: {
            idempotencyKey: "rev-004",
            providerId: "provider-test-001",
            decision: "APPROVE",
          },
          now: NOW,
        }),
      ProviderBusinessError,
    );
  });

  test("approval without whatsapp consent leaves provider ineligible for routing", () => {
    const reviewed = applyProviderReview({
      provider: pendingProvider,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      command: {
        idempotencyKey: "rev-005",
        providerId: "provider-test-001",
        decision: "APPROVE",
        whatsappConsent: false,
      },
      now: NOW,
    });
    assert.equal(reviewed.status, "APPROVED");
    assert.equal(reviewed.whatsappConsent, false);
    // Still not eligible — no consent recorded (isProviderEligibleForRouting already imported at top)
    assert.equal(isProviderEligibleForRouting(reviewed), false);
  });
});

// ---------------------------------------------------------------------------
// Request creation and transitions
// ---------------------------------------------------------------------------

describe("buildNewRequest", () => {
  const cmd = {
    idempotencyKey: "req-001",
    type: "MAINTENANCE" as const,
    category: "PLUMBING" as const,
    location: { communityId: "community-maple-heights", description: "Tower B" },
    originalMessage: "Pipe is leaking",
    originalLanguage: "en" as const,
    urgency: "NORMAL" as const,
  };

  test("resident creates a request starting as SUBMITTED", () => {
    const req = buildNewRequest({
      tenantId: TENANT,
      actorUserId: "user-resident-001",
      actorRole: "RESIDENT",
      communityId: "community-maple-heights",
      command: cmd,
      now: NOW,
    });
    assert.equal(req.status, "SUBMITTED");
    assert.equal(req.version, 0);
    assert.equal(req.tenantId, TENANT);
    assert.ok(req.requestId);
  });

  test("WORKER cannot create a request", () => {
    assert.throws(
      () =>
        buildNewRequest({
          tenantId: TENANT,
          actorUserId: "user-worker-001",
          actorRole: "WORKER",
          communityId: "community-maple-heights",
          command: cmd,
          now: NOW,
        }),
      AuthorizationError,
    );
  });

  test("SECURITY_GUARD cannot create a request", () => {
    assert.throws(
      () =>
        buildNewRequest({
          tenantId: TENANT,
          actorUserId: "user-guard-001",
          actorRole: "SECURITY_GUARD",
          communityId: "community-maple-heights",
          command: cmd,
          now: NOW,
        }),
      AuthorizationError,
    );
  });
});

describe("transitionRequest — authorization", () => {
  const baseReq = {
    tenantId: TENANT,
    requestId: "req-test-001",
    type: "MAINTENANCE" as const,
    category: "PLUMBING" as const,
    status: "SUBMITTED" as const,
    submittedByUserId: "user-resident-001",
    submittedForCommunityId: "community-maple-heights",
    location: { communityId: "community-maple-heights" },
    originalMessage: "Pipe leak",
    originalLanguage: "en" as const,
    urgency: "NORMAL" as const,
    requiresHumanReview: false,
    missingFields: [],
    offerCount: 0,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    version: 0,
  };

  test("WORKER cannot cancel a request", () => {
    assert.throws(
      () => transitionRequest(baseReq, "CANCEL", "WORKER", NOW),
      AuthorizationError,
    );
  });

  test("RESIDENT can cancel a request", () => {
    const next = transitionRequest(baseReq, "CANCEL", "RESIDENT", NOW);
    assert.equal(next.status, "CANCELLED");
    assert.ok(next.closedAt);
  });

  test("transition increments version", () => {
    const next = transitionRequest(baseReq, "VALIDATE", "AMC_MANAGER", NOW);
    assert.equal(next.version, 1);
  });

  test("cancellation sets closureReason", () => {
    const next = transitionRequest(baseReq, "CANCEL", "RESIDENT", NOW, {
      closureReason: "Changed my mind",
    });
    assert.equal(next.closureReason, "Changed my mind");
  });
});
