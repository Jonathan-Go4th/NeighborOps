import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  buildGatePass,
  revokeGatePass,
  recordGateAction,
  GatePassError,
} from "../../src/application/gate-passes.js";
import { AuthorizationError } from "../../src/domain/authorization.js";
import type { GatePass } from "../../src/domain/schemas.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");
const FUTURE = new Date(NOW.getTime() + 2 * 3600_000);
const FAR_FUTURE = new Date(NOW.getTime() + 24 * 3600_000);
const PAST = new Date(NOW.getTime() - 1000);
const TENANT = "tenant-amc-001";
const COMMUNITY = "community-maple-heights";

const validCommand = {
  idempotencyKey: "gp-001",
  communityId: COMMUNITY,
  type: "VISITOR" as const,
  visitorName: "Ravi Plumber",
  unitBeingVisited: "B-304",
  validFrom: NOW.toISOString(),
  validUntil: FUTURE.toISOString(),
  singleEntry: true,
};

describe("buildGatePass", () => {
  test("resident can create a gate pass", () => {
    const pass = buildGatePass({
      tenantId: TENANT,
      actorUserId: "user-resident-001",
      actorRole: "RESIDENT",
      command: validCommand,
      now: NOW,
    });
    assert.equal(pass.unitBeingVisited, "B-304");
    assert.equal(pass.visitorName, "Ravi Plumber");
    assert.equal(pass.singleEntry, true);
    assert.equal(pass.version, 0);
    assert.ok(pass.passId);
  });

  test("WORKER cannot create a gate pass", () => {
    assert.throws(
      () => buildGatePass({
        tenantId: TENANT,
        actorUserId: "user-worker-001",
        actorRole: "WORKER",
        command: validCommand,
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("validUntil before validFrom throws GatePassError", () => {
    assert.throws(
      () => buildGatePass({
        tenantId: TENANT,
        actorUserId: "user-resident-001",
        actorRole: "RESIDENT",
        command: { ...validCommand, validFrom: FUTURE.toISOString(), validUntil: NOW.toISOString() },
        now: NOW,
      }),
      GatePassError,
    );
  });

  test("already-expired pass throws GatePassError", () => {
    assert.throws(
      () => buildGatePass({
        tenantId: TENANT,
        actorUserId: "user-resident-001",
        actorRole: "RESIDENT",
        command: { ...validCommand, validFrom: new Date(NOW.getTime() - 3600_000).toISOString(), validUntil: PAST.toISOString() },
        now: NOW,
      }),
      GatePassError,
    );
  });
});

describe("revokeGatePass", () => {
  const pass: GatePass = {
    tenantId: TENANT,
    passId: "pass-001",
    communityId: COMMUNITY,
    issuedByUserId: "user-resident-001",
    type: "VISITOR",
    visitorName: "Ravi Plumber",
    unitBeingVisited: "B-304",
    validFrom: NOW.toISOString(),
    validUntil: FAR_FUTURE.toISOString(),
    singleEntry: true,
    idempotencyKey: "gp-001",
    createdAt: NOW.toISOString(),
    version: 0,
  };

  test("resident can revoke their own pass", () => {
    const revoked = revokeGatePass({
      pass,
      actorUserId: "user-resident-001",
      actorRole: "RESIDENT",
      command: { idempotencyKey: "rev-001", passId: "pass-001" },
      now: NOW,
    });
    assert.ok(revoked.revokedAt);
    assert.equal(revoked.revokedByUserId, "user-resident-001");
    assert.equal(revoked.version, 1);
  });

  test("cannot revoke an already-revoked pass", () => {
    const revokedPass = { ...pass, revokedAt: NOW.toISOString() };
    assert.throws(
      () => revokeGatePass({
        pass: revokedPass,
        actorUserId: "user-resident-001",
        actorRole: "RESIDENT",
        command: { idempotencyKey: "rev-002", passId: "pass-001" },
        now: NOW,
      }),
      GatePassError,
    );
  });

  test("SECURITY_GUARD cannot revoke a gate pass", () => {
    assert.throws(
      () => revokeGatePass({
        pass,
        actorUserId: "user-guard-001",
        actorRole: "SECURITY_GUARD",
        command: { idempotencyKey: "rev-003", passId: "pass-001" },
        now: NOW,
      }),
      AuthorizationError,
    );
  });
});

describe("recordGateAction", () => {
  const pass: GatePass = {
    tenantId: TENANT,
    passId: "pass-002",
    communityId: COMMUNITY,
    issuedByUserId: "user-resident-001",
    type: "VISITOR",
    visitorName: "Delivery Person",
    unitBeingVisited: "A-101",
    validFrom: NOW.toISOString(),
    validUntil: FAR_FUTURE.toISOString(),
    singleEntry: true,
    idempotencyKey: "gp-002",
    createdAt: NOW.toISOString(),
    version: 0,
  };

  test("security guard can record entry", () => {
    const updated = recordGateAction({
      pass,
      actorUserId: "user-guard-001",
      actorRole: "SECURITY_GUARD",
      command: { idempotencyKey: "ent-001", passId: "pass-002", action: "ENTRY" },
      now: NOW,
    });
    assert.ok(updated.entryRecordedAt);
    assert.equal(updated.guardUserId, "user-guard-001");
  });

  test("cannot record entry for revoked pass", () => {
    const revokedPass = { ...pass, revokedAt: NOW.toISOString() };
    assert.throws(
      () => recordGateAction({
        pass: revokedPass,
        actorUserId: "user-guard-001",
        actorRole: "SECURITY_GUARD",
        command: { idempotencyKey: "ent-002", passId: "pass-002", action: "ENTRY" },
        now: NOW,
      }),
      GatePassError,
    );
  });

  test("single-entry pass cannot be used twice", () => {
    const usedPass = { ...pass, entryRecordedAt: NOW.toISOString() };
    assert.throws(
      () => recordGateAction({
        pass: usedPass,
        actorUserId: "user-guard-001",
        actorRole: "SECURITY_GUARD",
        command: { idempotencyKey: "ent-003", passId: "pass-002", action: "ENTRY" },
        now: NOW,
      }),
      GatePassError,
    );
  });

  test("cannot use pass before validFrom", () => {
    const futurePass = { ...pass, validFrom: FAR_FUTURE.toISOString(), validUntil: new Date(FAR_FUTURE.getTime() + 3600_000).toISOString() };
    assert.throws(
      () => recordGateAction({
        pass: futurePass,
        actorUserId: "user-guard-001",
        actorRole: "SECURITY_GUARD",
        command: { idempotencyKey: "ent-004", passId: "pass-002", action: "ENTRY" },
        now: NOW,
      }),
      GatePassError,
    );
  });

  test("RESIDENT cannot record gate entry", () => {
    assert.throws(
      () => recordGateAction({
        pass,
        actorUserId: "user-resident-001",
        actorRole: "RESIDENT",
        command: { idempotencyKey: "ent-005", passId: "pass-002", action: "ENTRY" },
        now: NOW,
      }),
      AuthorizationError,
    );
  });
});
