import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  applyEvent,
  canApplyEvent,
  availableEvents,
  InvalidTransitionError,
  TERMINAL_STATES,
} from "../../src/domain/state-machine.js";
import type { RequestStatus } from "../../src/domain/schemas.js";

describe("state-machine", () => {
  // ---------------------------------------------------------------------------
  // Happy path transitions
  // ---------------------------------------------------------------------------

  test("SUBMITTED → VALIDATE → VALIDATED", () => {
    assert.equal(applyEvent("SUBMITTED", "VALIDATE"), "VALIDATED");
  });

  test("SUBMITTED → REQUEST_INFO → NEEDS_INFO → INFO_PROVIDED → SUBMITTED", () => {
    assert.equal(applyEvent("SUBMITTED", "REQUEST_INFO"), "NEEDS_INFO");
    assert.equal(applyEvent("NEEDS_INFO", "INFO_PROVIDED"), "SUBMITTED");
  });

  test("full happy path: VALIDATED → ... → RESOLVED", () => {
    let s: RequestStatus = "VALIDATED";
    s = applyEvent(s, "OFFER");
    assert.equal(s, "OFFERED");
    s = applyEvent(s, "ACCEPT");
    assert.equal(s, "ASSIGNED");
    s = applyEvent(s, "BEGIN_WORK");
    assert.equal(s, "IN_PROGRESS");
    s = applyEvent(s, "SUBMIT_EVIDENCE");
    assert.equal(s, "EVIDENCE_SUBMITTED");
    s = applyEvent(s, "RESIDENT_CONFIRMS");
    assert.equal(s, "RESOLVED");
  });

  test("approval detour: ASSIGNED → REQUEST_APPROVAL → APPROVAL_PENDING → APPROVAL_GRANTED → IN_PROGRESS", () => {
    let s: RequestStatus = "ASSIGNED";
    s = applyEvent(s, "REQUEST_APPROVAL");
    assert.equal(s, "APPROVAL_PENDING");
    s = applyEvent(s, "APPROVAL_GRANTED");
    assert.equal(s, "IN_PROGRESS");
  });

  test("approval rejected → ESCALATED (terminal)", () => {
    const s = applyEvent("APPROVAL_PENDING", "APPROVAL_REJECTED");
    assert.equal(s, "ESCALATED");
  });

  test("unfulfilled retry path: OFFERED → NO_ACCEPTANCE → UNFULFILLED → RETRY → OFFERED", () => {
    let s: RequestStatus = "OFFERED";
    s = applyEvent(s, "NO_ACCEPTANCE");
    assert.equal(s, "UNFULFILLED");
    s = applyEvent(s, "RETRY");
    assert.equal(s, "OFFERED");
  });

  test("expire after unfulfilled: UNFULFILLED → EXPIRE → EXPIRED (terminal)", () => {
    const s = applyEvent("UNFULFILLED", "EXPIRE");
    assert.equal(s, "EXPIRED");
  });

  test("dispute reopens: EVIDENCE_SUBMITTED → RESIDENT_DISPUTES → REOPENED → OFFER → OFFERED", () => {
    let s: RequestStatus = "EVIDENCE_SUBMITTED";
    s = applyEvent(s, "RESIDENT_DISPUTES");
    assert.equal(s, "REOPENED");
    s = applyEvent(s, "OFFER");
    assert.equal(s, "OFFERED");
  });

  test("re-offer to broader pool stays in OFFERED", () => {
    const s = applyEvent("OFFERED", "OFFER");
    assert.equal(s, "OFFERED");
  });

  // ---------------------------------------------------------------------------
  // Cancellation
  // ---------------------------------------------------------------------------

  test("CANCEL allowed from SUBMITTED", () => {
    assert.equal(applyEvent("SUBMITTED", "CANCEL"), "CANCELLED");
  });

  test("CANCEL allowed from ASSIGNED", () => {
    assert.equal(applyEvent("ASSIGNED", "CANCEL"), "CANCELLED");
  });

  test("CANCEL NOT allowed from IN_PROGRESS", () => {
    assert.throws(
      () => applyEvent("IN_PROGRESS", "CANCEL"),
      InvalidTransitionError,
    );
  });

  // ---------------------------------------------------------------------------
  // Rejection (intake-time only)
  // ---------------------------------------------------------------------------

  test("REJECT allowed from SUBMITTED", () => {
    assert.equal(applyEvent("SUBMITTED", "REJECT"), "REJECTED");
  });

  test("REJECT NOT allowed from ASSIGNED", () => {
    assert.throws(
      () => applyEvent("ASSIGNED", "REJECT"),
      InvalidTransitionError,
    );
  });

  // ---------------------------------------------------------------------------
  // Terminal state invariants
  // ---------------------------------------------------------------------------

  test("terminal states cannot be transitioned out of", () => {
    for (const terminal of TERMINAL_STATES) {
      assert.throws(
        () => applyEvent(terminal, "VALIDATE"),
        InvalidTransitionError,
        `Expected terminal state ${terminal} to throw`,
      );
    }
  });

  test("RESOLVED is terminal — cannot accept any event", () => {
    const events = availableEvents("RESOLVED");
    assert.equal(events.length, 0);
  });

  test("EXPIRED is terminal — cannot accept any event", () => {
    assert.deepEqual(availableEvents("EXPIRED"), []);
  });

  // ---------------------------------------------------------------------------
  // canApplyEvent
  // ---------------------------------------------------------------------------

  test("canApplyEvent returns true for valid transition", () => {
    assert.equal(canApplyEvent("SUBMITTED", "VALIDATE"), true);
  });

  test("canApplyEvent returns false for invalid transition", () => {
    assert.equal(canApplyEvent("SUBMITTED", "SUBMIT_EVIDENCE"), false);
  });

  test("canApplyEvent returns false for terminal state", () => {
    assert.equal(canApplyEvent("RESOLVED", "VALIDATE"), false);
  });

  // ---------------------------------------------------------------------------
  // Business rule: RESOLVED requires evidence submission
  // (cannot jump from ASSIGNED directly to RESOLVED)
  // ---------------------------------------------------------------------------

  test("cannot resolve directly from IN_PROGRESS without evidence", () => {
    assert.throws(
      () => applyEvent("IN_PROGRESS", "RESIDENT_CONFIRMS"),
      InvalidTransitionError,
    );
  });

  test("cannot expire from OFFERED — must go UNFULFILLED first", () => {
    assert.throws(
      () => applyEvent("OFFERED", "EXPIRE"),
      InvalidTransitionError,
    );
  });
});
