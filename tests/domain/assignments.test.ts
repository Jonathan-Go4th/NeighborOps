import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  buildWorkerAssignment,
  buildProviderAssignment,
  applyAssignmentResponse,
  timeoutAssignment,
  ASSIGNMENT_TIMEOUT_MS,
  AssignmentError,
} from "../../src/application/assignments.js";
import type { MaintenanceRequest, Worker, ServiceProvider } from "../../src/domain/schemas.js";
import { AuthorizationError } from "../../src/domain/authorization.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");
const TENANT = "tenant-amc-001";

const baseRequest: MaintenanceRequest = {
  tenantId: TENANT,
  requestId: "req-001",
  type: "MAINTENANCE",
  category: "PLUMBING",
  status: "VALIDATED",
  submittedByUserId: "user-resident-001",
  submittedForCommunityId: "community-maple-heights",
  location: { communityId: "community-maple-heights", tower: "B" },
  originalMessage: "Pipe is leaking",
  originalLanguage: "en",
  urgency: "NORMAL",
  requiresHumanReview: false,
  missingFields: [],
  offerCount: 0,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  version: 0,
};

const baseWorker: Worker = {
  tenantId: TENANT,
  workerId: "worker-001",
  userId: "user-worker-001",
  skills: ["PLUMBING"],
  authorizedCommunityIds: ["community-maple-heights"],
  languages: ["en", "hi"],
  active: true,
  currentLoad: 0,
  createdAt: NOW.toISOString(),
  version: 0,
};

const baseProvider: ServiceProvider = {
  tenantId: TENANT,
  providerId: "provider-001",
  name: "Suresh Plumbing Works",
  phone: "+91-9876543212",
  whatsappNumber: "+91-9876543212",
  serviceCategories: ["PLUMBING"],
  languages: ["en", "hi"],
  serviceArea: "Koramangala",
  authorizedCommunityIds: ["community-maple-heights"],
  source: "AMC_ROSTER",
  status: "APPROVED",
  whatsappConsent: true,
  consentRecordedAt: NOW.toISOString(),
  completedJobCount: 12,
  createdAt: NOW.toISOString(),
  version: 0,
};

describe("buildWorkerAssignment", () => {
  test("creates OFFERED assignment and transitions request to OFFERED", () => {
    const { assignment, updatedRequest } = buildWorkerAssignment({
      tenantId: TENANT,
      actorRole: "AMC_MANAGER",
      command: { idempotencyKey: "idem-001", requestId: "req-001", workerId: "worker-001" },
      worker: baseWorker,
      request: baseRequest,
      now: NOW,
    });
    assert.equal(assignment.status, "OFFERED");
    assert.equal(assignment.workerId, "worker-001");
    assert.equal(updatedRequest.status, "OFFERED");
    assert.equal(updatedRequest.assignedWorkerId, "worker-001");
    assert.equal(updatedRequest.offerCount, 1);
    assert.ok(assignment.timeoutAt > NOW.toISOString());
  });

  test("timeout is 4 hours from now", () => {
    const { assignment } = buildWorkerAssignment({
      tenantId: TENANT,
      actorRole: "AMC_MANAGER",
      command: { idempotencyKey: "idem-002", requestId: "req-001", workerId: "worker-001" },
      worker: baseWorker,
      request: baseRequest,
      now: NOW,
    });
    const diff = new Date(assignment.timeoutAt).getTime() - NOW.getTime();
    assert.equal(diff, ASSIGNMENT_TIMEOUT_MS);
  });

  test("RESIDENT cannot assign a worker", () => {
    assert.throws(
      () => buildWorkerAssignment({
        tenantId: TENANT,
        actorRole: "RESIDENT",
        command: { idempotencyKey: "idem-003", requestId: "req-001", workerId: "worker-001" },
        worker: baseWorker,
        request: baseRequest,
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("inactive worker cannot be assigned", () => {
    assert.throws(
      () => buildWorkerAssignment({
        tenantId: TENANT,
        actorRole: "AMC_MANAGER",
        command: { idempotencyKey: "idem-004", requestId: "req-001", workerId: "worker-001" },
        worker: { ...baseWorker, active: false },
        request: baseRequest,
        now: NOW,
      }),
      AssignmentError,
    );
  });

  test("worker without matching skill cannot be assigned", () => {
    assert.throws(
      () => buildWorkerAssignment({
        tenantId: TENANT,
        actorRole: "AMC_MANAGER",
        command: { idempotencyKey: "idem-005", requestId: "req-001", workerId: "worker-001" },
        worker: { ...baseWorker, skills: ["ELECTRICAL"] },
        request: baseRequest,
        now: NOW,
      }),
      AssignmentError,
    );
  });

  test("worker not authorized for community cannot be assigned", () => {
    assert.throws(
      () => buildWorkerAssignment({
        tenantId: TENANT,
        actorRole: "AMC_MANAGER",
        command: { idempotencyKey: "idem-006", requestId: "req-001", workerId: "worker-001" },
        worker: { ...baseWorker, authorizedCommunityIds: ["other-community"] },
        request: baseRequest,
        now: NOW,
      }),
      AssignmentError,
    );
  });

  test("re-offer increments offerCount", () => {
    const alreadyOffered = { ...baseRequest, status: "OFFERED" as const, offerCount: 1 };
    const { updatedRequest } = buildWorkerAssignment({
      tenantId: TENANT,
      actorRole: "AMC_MANAGER",
      command: { idempotencyKey: "idem-007", requestId: "req-001", workerId: "worker-001" },
      worker: baseWorker,
      request: alreadyOffered,
      now: NOW,
    });
    assert.equal(updatedRequest.offerCount, 2);
  });
});

describe("buildProviderAssignment", () => {
  test("creates OFFERED assignment for eligible provider", () => {
    const { assignment, updatedRequest } = buildProviderAssignment({
      tenantId: TENANT,
      actorRole: "AMC_MANAGER",
      command: { idempotencyKey: "idem-010", requestId: "req-001", providerId: "provider-001" },
      provider: baseProvider,
      request: baseRequest,
      now: NOW,
    });
    assert.equal(assignment.status, "OFFERED");
    assert.equal(assignment.providerId, "provider-001");
    assert.equal(updatedRequest.assignedProviderId, "provider-001");
  });

  test("non-approved provider cannot be assigned", () => {
    assert.throws(
      () => buildProviderAssignment({
        tenantId: TENANT,
        actorRole: "AMC_MANAGER",
        command: { idempotencyKey: "idem-011", requestId: "req-001", providerId: "provider-001" },
        provider: { ...baseProvider, status: "PENDING_VERIFICATION" },
        request: baseRequest,
        now: NOW,
      }),
      AssignmentError,
    );
  });

  test("provider without whatsapp consent cannot be assigned", () => {
    assert.throws(
      () => buildProviderAssignment({
        tenantId: TENANT,
        actorRole: "AMC_MANAGER",
        command: { idempotencyKey: "idem-012", requestId: "req-001", providerId: "provider-001" },
        provider: { ...baseProvider, whatsappConsent: false },
        request: baseRequest,
        now: NOW,
      }),
      AssignmentError,
    );
  });
});

describe("applyAssignmentResponse", () => {
  const offeredAssignment = {
    tenantId: TENANT,
    assignmentId: "asgn-001",
    requestId: "req-001",
    workerId: "worker-001",
    status: "OFFERED" as const,
    offeredAt: NOW.toISOString(),
    timeoutAt: new Date(NOW.getTime() + ASSIGNMENT_TIMEOUT_MS).toISOString(),
    idempotencyKey: "idem-020",
    version: 0,
  };

  test("worker can accept assignment", () => {
    const { updatedAssignment, requestEvent } = applyAssignmentResponse({
      assignment: offeredAssignment,
      actorRole: "WORKER",
      command: { idempotencyKey: "resp-001", assignmentId: "asgn-001", response: "ACCEPT" },
      now: NOW,
    });
    assert.equal(updatedAssignment.status, "ACCEPTED");
    assert.equal(requestEvent, "ACCEPT");
    assert.equal(updatedAssignment.version, 1);
    assert.ok(updatedAssignment.respondedAt);
  });

  test("worker can reject assignment — request stays offered", () => {
    const { updatedAssignment, requestEvent } = applyAssignmentResponse({
      assignment: offeredAssignment,
      actorRole: "WORKER",
      command: { idempotencyKey: "resp-002", assignmentId: "asgn-001", response: "REJECT", rejectionReason: "Not available" },
      now: NOW,
    });
    assert.equal(updatedAssignment.status, "REJECTED");
    assert.equal(requestEvent, "OFFER"); // request can be re-offered
  });

  test("RESIDENT cannot respond to assignment", () => {
    assert.throws(
      () => applyAssignmentResponse({
        assignment: offeredAssignment,
        actorRole: "RESIDENT",
        command: { idempotencyKey: "resp-003", assignmentId: "asgn-001", response: "ACCEPT" },
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("cannot respond to already-accepted assignment", () => {
    assert.throws(
      () => applyAssignmentResponse({
        assignment: { ...offeredAssignment, status: "ACCEPTED" },
        actorRole: "WORKER",
        command: { idempotencyKey: "resp-004", assignmentId: "asgn-001", response: "ACCEPT" },
        now: NOW,
      }),
      AssignmentError,
    );
  });

  test("cannot respond to timed-out assignment", () => {
    const pastTimeout = new Date(NOW.getTime() - 1000);
    assert.throws(
      () => applyAssignmentResponse({
        assignment: { ...offeredAssignment, timeoutAt: pastTimeout.toISOString() },
        actorRole: "WORKER",
        command: { idempotencyKey: "resp-005", assignmentId: "asgn-001", response: "ACCEPT" },
        now: NOW,
      }),
      AssignmentError,
    );
  });
});

describe("timeoutAssignment", () => {
  test("times out an overdue assignment", () => {
    const overdue = {
      tenantId: TENANT,
      assignmentId: "asgn-002",
      requestId: "req-001",
      workerId: "worker-001",
      status: "OFFERED" as const,
      offeredAt: new Date(NOW.getTime() - 5 * 3600_000).toISOString(),
      timeoutAt: new Date(NOW.getTime() - 1000).toISOString(),
      idempotencyKey: "idem-030",
      version: 0,
    };
    const { updatedAssignment, requestEvent } = timeoutAssignment({ assignment: overdue, now: NOW });
    assert.equal(updatedAssignment.status, "TIMED_OUT");
    assert.equal(requestEvent, "NO_ACCEPTANCE");
  });

  test("cannot time out a non-expired assignment", () => {
    const future = {
      tenantId: TENANT,
      assignmentId: "asgn-003",
      requestId: "req-001",
      workerId: "worker-001",
      status: "OFFERED" as const,
      offeredAt: NOW.toISOString(),
      timeoutAt: new Date(NOW.getTime() + ASSIGNMENT_TIMEOUT_MS).toISOString(),
      idempotencyKey: "idem-031",
      version: 0,
    };
    assert.throws(() => timeoutAssignment({ assignment: future, now: NOW }), AssignmentError);
  });
});
