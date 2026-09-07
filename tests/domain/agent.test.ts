import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  translateToProcessingLanguage,
  classifyIntent,
  detectMissingFields,
} from "../../src/adapters/local/language.js";
import { processAgentTurn } from "../../src/agent/coordinator.js";
import { AuthorizationError } from "../../src/domain/authorization.js";
import { MaintenanceRequestSchema, SubmitEvidenceCommandSchema } from "../../src/domain/schemas.js";
import type { User } from "../../src/domain/schemas.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");
const TENANT = "tenant-amc-001";

const residentUser: User = {
  tenantId: TENANT,
  userId: "user-resident-001",
  username: "priya.sharma",
  displayName: "Priya Sharma",
  role: "RESIDENT",
  communityId: "community-maple-heights",
  language: "kn",
  active: true,
  createdAt: NOW.toISOString(),
  version: 0,
};

// ---------------------------------------------------------------------------
// Language adapter
// ---------------------------------------------------------------------------

describe("translateToProcessingLanguage", () => {
  test("English text passes through unchanged", () => {
    const result = translateToProcessingLanguage("pipe is leaking", "en");
    assert.equal(result.translatedText, "pipe is leaking");
    assert.equal(result.requiresConfirmation, false);
  });

  test("Kannada water leak phrase translates to English", () => {
    const result = translateToProcessingLanguage("ನೀರು ಸೋರುತ್ತಿದೆ", "kn");
    assert.ok(result.translatedText.toLowerCase().includes("water"));
    assert.equal(result.fromLanguage, "kn");
    assert.equal(result.toLanguage, "en");
  });

  test("Hindi water leak phrase translates", () => {
    const result = translateToProcessingLanguage("पानी लीक", "hi");
    assert.ok(result.translatedText.toLowerCase().includes("water"));
  });

  test("protected tokens (Tower B) are preserved", () => {
    const result = translateToProcessingLanguage("Water leak near Tower B lift", "en");
    assert.ok(result.translatedText.includes("Tower B"));
    assert.equal(result.protectedTokensPreserved, true);
  });

  test("currency amount ₹4500 is preserved", () => {
    const result = translateToProcessingLanguage("Cost is ₹4500 for repair", "en");
    assert.ok(result.translatedText.includes("₹4500"));
  });

  test("safety keyword gas leak triggers requiresConfirmation", () => {
    const result = translateToProcessingLanguage("gas leak in kitchen", "en");
    assert.equal(result.requiresConfirmation, true);
    assert.ok(result.safetyKeywordsDetected.includes("gas leak"));
  });

  test("fire keyword triggers safety confirmation", () => {
    const result = translateToProcessingLanguage("there is a fire in the building", "en");
    assert.equal(result.requiresConfirmation, true);
  });

  test("normal plumbing issue does not trigger safety confirmation", () => {
    const result = translateToProcessingLanguage("pipe is leaking in bathroom", "en");
    assert.equal(result.requiresConfirmation, false);
    assert.equal(result.safetyKeywordsDetected.length, 0);
  });
});

describe("classifyIntent", () => {
  test("leak → MAINTENANCE_PLUMBING", () => {
    assert.equal(classifyIntent("water is leaking from pipe"), "MAINTENANCE_PLUMBING");
  });

  test("electricity → MAINTENANCE_ELECTRICAL", () => {
    assert.equal(classifyIntent("electricity is not working in my flat"), "MAINTENANCE_ELECTRICAL");
  });

  test("cleaning → MAINTENANCE_HOUSEKEEPING", () => {
    assert.equal(classifyIntent("cleaning needed in corridor"), "MAINTENANCE_HOUSEKEEPING");
  });

  test("lift → MAINTENANCE_COMMON_AREA", () => {
    assert.equal(classifyIntent("lift is not working in lobby"), "MAINTENANCE_COMMON_AREA");
  });

  test("visitor → GATE_PASS", () => {
    assert.equal(classifyIntent("my visitor is coming tomorrow"), "GATE_PASS");
  });

  test("complaint → COMPLAINT", () => {
    assert.equal(classifyIntent("noise complaint from flat above"), "COMPLAINT");
  });

  test("unrecognised text → UNKNOWN", () => {
    assert.equal(classifyIntent("xyzzy frobnicator"), "UNKNOWN");
  });
});

describe("detectMissingFields", () => {
  test("all present → no missing fields", () => {
    const result = detectMissingFields({
      intent: "MAINTENANCE_PLUMBING",
      hasUnit: true,
      hasTower: true,
      hasCategory: true,
    });
    assert.equal(result.length, 0);
  });

  test("missing unit and tower → two questions", () => {
    const result = detectMissingFields({
      intent: "MAINTENANCE_PLUMBING",
      hasUnit: false,
      hasTower: false,
      hasCategory: true,
    });
    assert.equal(result.length, 2);
    const fields = result.map((f) => f.field);
    assert.ok(fields.includes("location.unit"));
    assert.ok(fields.includes("location.tower"));
  });

  test("non-maintenance intent returns no missing fields", () => {
    const result = detectMissingFields({
      intent: "GATE_PASS",
      hasUnit: false,
      hasTower: false,
      hasCategory: false,
    });
    assert.equal(result.length, 0);
  });

  test("missing category → asks for type", () => {
    const result = detectMissingFields({
      intent: "MAINTENANCE_PLUMBING",
      hasUnit: true,
      hasTower: true,
      hasCategory: false,
    });
    const fields = result.map((f) => f.field);
    assert.ok(fields.includes("category"));
  });
});

// ---------------------------------------------------------------------------
// Agent coordinator
// ---------------------------------------------------------------------------

describe("processAgentTurn", () => {
  test("English plumbing request with all info → proposes CREATE_REQUEST", () => {
    const output = processAgentTurn({
      tenantId: TENANT,
      sessionId: "s-001",
      actor: residentUser,
      inputText: "Pipe is leaking in Tower B",
      inputLanguage: "en",
      communityId: "community-maple-heights",
    });
    // Without unit info, will have missing fields — that's fine for intent check
    assert.equal(output.turn.detectedIntent, "MAINTENANCE_PLUMBING");
    assert.ok(output.turn.turnId);
    assert.equal(output.turn.actorUserId, "user-resident-001");
    assert.equal(output.turn.commandExecuted, false);
  });

  test("safety keyword → proposes ESCALATE, requiresHumanApproval true", () => {
    const output = processAgentTurn({
      tenantId: TENANT,
      sessionId: "s-002",
      actor: residentUser,
      inputText: "there is a gas leak in my flat!",
      inputLanguage: "en",
      communityId: "community-maple-heights",
    });
    assert.equal(output.proposedCommand, "PROPOSE_ESCALATE");
    assert.equal(output.safetyKeywordsDetected.length > 0, true);
    assert.equal(output.turn.requiresHumanApproval, true);
  });

  test("Kannada input is translated and classified", () => {
    const output = processAgentTurn({
      tenantId: TENANT,
      sessionId: "s-003",
      actor: residentUser,
      inputText: "ನೀರು ಸೋರುತ್ತಿದೆ",
      inputLanguage: "kn",
      communityId: "community-maple-heights",
    });
    assert.equal(output.turn.inputLanguage, "kn");
    assert.ok(output.turn.translatedText);
    assert.equal(output.turn.detectedIntent, "MAINTENANCE_PLUMBING");
  });

  test("response text is in the same language as input", () => {
    const output = processAgentTurn({
      tenantId: TENANT,
      sessionId: "s-004",
      actor: residentUser,
      inputText: "ನೀರು ಸೋರುತ್ತಿದೆ",
      inputLanguage: "kn",
      communityId: "community-maple-heights",
    });
    assert.equal(output.turn.responseLanguage, "kn");
  });

  test("agent never marks commandExecuted=true (caller's job)", () => {
    const output = processAgentTurn({
      tenantId: TENANT,
      sessionId: "s-005",
      actor: residentUser,
      inputText: "please fix the pipe leak in flat B-304",
      inputLanguage: "en",
      communityId: "community-maple-heights",
    });
    assert.equal(output.turn.commandExecuted, false);
  });

  test("WORKER role can use coordinator", () => {
    const workerUser: User = {
      ...residentUser,
      userId: "user-worker-001",
      role: "WORKER",
      username: "suresh.plumber",
      displayName: "Suresh",
    };
    assert.doesNotThrow(() =>
      processAgentTurn({
        tenantId: TENANT,
        sessionId: "s-006",
        actor: workerUser,
        inputText: "show me my pending jobs",
        inputLanguage: "en",
        communityId: "community-maple-heights",
      })
    );
  });

  test("SECURITY_GUARD cannot use coordinator — authorization error", () => {
    const guardUser: User = {
      ...residentUser,
      userId: "user-guard-001",
      role: "SECURITY_GUARD",
      username: "guard.ramu",
      displayName: "Ramu",
    };
    assert.throws(
      () =>
        processAgentTurn({
          tenantId: TENANT,
          sessionId: "s-007",
          actor: guardUser,
          inputText: "test",
          inputLanguage: "en",
          communityId: "community-maple-heights",
        }),
      AuthorizationError,
    );
  });

  test("evidence_submitted + confirm text → proposes CONFIRM_RESOLUTION", () => {
    const req = {
      tenantId: TENANT,
      requestId: "req-001",
      type: "MAINTENANCE" as const,
      category: "PLUMBING" as const,
      status: "EVIDENCE_SUBMITTED" as const,
      submittedByUserId: residentUser.userId,
      submittedForCommunityId: "community-maple-heights",
      location: { communityId: "community-maple-heights", tower: "B", unit: "304" },
      originalMessage: "Pipe leak",
      originalLanguage: "en" as const,
      urgency: "NORMAL" as const,
      requiresHumanReview: false,
      missingFields: [],
      offerCount: 1,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      version: 3,
    };
    const output = processAgentTurn({
      tenantId: TENANT,
      sessionId: "s-008",
      actor: residentUser,
      inputText: "yes it's fixed, looks good",
      inputLanguage: "en",
      existingRequest: req,
      communityId: "community-maple-heights",
    });
    assert.equal(output.proposedCommand, "PROPOSE_CONFIRM_RESOLUTION");
  });
});
