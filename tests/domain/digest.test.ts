import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildDigest, identifyRecurringIssues } from "../../src/application/digest.js";
import { AuthorizationError } from "../../src/domain/authorization.js";
import type { MaintenanceRequest } from "../../src/domain/schemas.js";

const TENANT = "tenant-amc-001";
const COMMUNITY = "community-maple-heights";
const NOW = new Date("2026-09-07T10:00:00.000Z");
const WEEK_AGO = new Date(NOW.getTime() - 7 * 24 * 3600_000);

function makeRequest(overrides: Partial<MaintenanceRequest>): MaintenanceRequest {
  return {
    tenantId: TENANT,
    requestId: `req-${Math.random().toString(36).slice(2)}`,
    type: "MAINTENANCE",
    category: "PLUMBING",
    status: "SUBMITTED",
    submittedByUserId: "user-resident-001",
    submittedForCommunityId: COMMUNITY,
    location: { communityId: COMMUNITY, tower: "B" },
    originalMessage: "Pipe leak",
    originalLanguage: "en",
    urgency: "NORMAL",
    requiresHumanReview: false,
    missingFields: [],
    offerCount: 0,
    createdAt: new Date(WEEK_AGO.getTime() + 3600_000).toISOString(),
    updatedAt: new Date(WEEK_AGO.getTime() + 3600_000).toISOString(),
    version: 0,
    ...overrides,
  };
}

describe("identifyRecurringIssues", () => {
  test("two plumbing requests in Tower B form a recurring issue", () => {
    const reqs = [
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
    ];
    const issues = identifyRecurringIssues({ requests: reqs, communityId: COMMUNITY, periodStart: WEEK_AGO, periodEnd: NOW });
    assert.equal(issues.length, 1);
    assert.equal(issues[0].count, 2);
    assert.ok(issues[0].theme.toLowerCase().includes("plumbing"));
    assert.ok(issues[0].recommendedAction !== undefined);
  });

  test("single request is not recurring", () => {
    const reqs = [makeRequest({})];
    const issues = identifyRecurringIssues({ requests: reqs, communityId: COMMUNITY, periodStart: WEEK_AGO, periodEnd: NOW });
    assert.equal(issues.length, 0);
  });

  test("requests from different towers are separate issues", () => {
    const reqs = [
      makeRequest({ location: { communityId: COMMUNITY, tower: "A" } }),
      makeRequest({ location: { communityId: COMMUNITY, tower: "A" } }),
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
    ];
    const issues = identifyRecurringIssues({ requests: reqs, communityId: COMMUNITY, periodStart: WEEK_AGO, periodEnd: NOW });
    assert.equal(issues.length, 2);
  });

  test("requests outside the period are excluded", () => {
    const oldReq = makeRequest({ createdAt: new Date(WEEK_AGO.getTime() - 1000).toISOString(), updatedAt: new Date(WEEK_AGO.getTime() - 1000).toISOString() });
    const reqs = [oldReq, oldReq];
    const issues = identifyRecurringIssues({ requests: reqs, communityId: COMMUNITY, periodStart: WEEK_AGO, periodEnd: NOW });
    assert.equal(issues.length, 0);
  });

  test("resolved count is tracked", () => {
    const reqs = [
      makeRequest({ status: "RESOLVED" }),
      makeRequest({ status: "RESOLVED" }),
      makeRequest({ status: "SUBMITTED" }),
    ];
    const issues = identifyRecurringIssues({ requests: reqs, communityId: COMMUNITY, periodStart: WEEK_AGO, periodEnd: NOW });
    assert.equal(issues[0].resolvedCount, 2);
    assert.equal(issues[0].count, 3);
  });
});

describe("buildDigest", () => {
  test("manager can generate a digest", () => {
    const reqs = [
      makeRequest({ status: "RESOLVED" }),
      makeRequest({ status: "ESCALATED" }),
      makeRequest({ status: "SUBMITTED" }),
    ];
    const digest = buildDigest({
      tenantId: TENANT,
      communityId: COMMUNITY,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      requests: reqs,
      periodStart: WEEK_AGO,
      periodEnd: NOW,
      now: NOW,
    });
    assert.equal(digest.totalRequests, 3);
    assert.equal(digest.resolvedRequests, 1);
    assert.equal(digest.escalatedRequests, 1);
    assert.equal(digest.openRequests, 1);
    assert.ok(digest.digestId);
    assert.equal(digest.generatedByUserId, "user-manager-001");
  });

  test("WORKER cannot generate a digest", () => {
    assert.throws(
      () => buildDigest({
        tenantId: TENANT,
        communityId: COMMUNITY,
        actorUserId: "user-worker-001",
        actorRole: "WORKER",
        requests: [],
        periodStart: WEEK_AGO,
        periodEnd: NOW,
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("RESIDENT cannot generate a digest", () => {
    assert.throws(
      () => buildDigest({
        tenantId: TENANT,
        communityId: COMMUNITY,
        actorUserId: "user-resident-001",
        actorRole: "RESIDENT",
        requests: [],
        periodStart: WEEK_AGO,
        periodEnd: NOW,
        now: NOW,
      }),
      AuthorizationError,
    );
  });

  test("COMPLAINT requests excluded from non-reviewer digest", () => {
    const reqs = [
      makeRequest({ type: "COMPLAINT", status: "SUBMITTED" }),
      makeRequest({ type: "MAINTENANCE", status: "SUBMITTED" }),
    ];
    const digest = buildDigest({
      tenantId: TENANT,
      communityId: COMMUNITY,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      requests: reqs,
      periodStart: WEEK_AGO,
      periodEnd: NOW,
      now: NOW,
    });
    // COMPLAINT excluded for non-reviewer AMC_MANAGER (only MAINTENANCE included)
    assert.equal(digest.totalRequests, 1);
  });

  test("ASSOCIATION_REVIEWER sees sensitive requests", () => {
    const reqs = [
      makeRequest({ type: "COMPLAINT", status: "SUBMITTED" }),
      makeRequest({ type: "MAINTENANCE", status: "SUBMITTED" }),
    ];
    const digest = buildDigest({
      tenantId: TENANT,
      communityId: COMMUNITY,
      actorUserId: "user-reviewer-001",
      actorRole: "ASSOCIATION_REVIEWER",
      requests: reqs,
      periodStart: WEEK_AGO,
      periodEnd: NOW,
      now: NOW,
    });
    assert.equal(digest.totalRequests, 2);
  });

  test("digest contains recurring issues when 2+ same-area requests", () => {
    const reqs = [
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
      makeRequest({ location: { communityId: COMMUNITY, tower: "B" } }),
    ];
    const digest = buildDigest({
      tenantId: TENANT,
      communityId: COMMUNITY,
      actorUserId: "user-manager-001",
      actorRole: "AMC_MANAGER",
      requests: reqs,
      periodStart: WEEK_AGO,
      periodEnd: NOW,
      now: NOW,
    });
    assert.equal(digest.recurringIssues.length, 1);
    assert.equal(digest.recurringIssues[0].count, 3);
  });
});
