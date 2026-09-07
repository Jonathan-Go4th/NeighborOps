import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  findEligibleWorkers,
  findEligibleProviders,
  selectBestCandidate,
} from "../../src/application/routing.js";
import type { MaintenanceRequest, Worker, ServiceProvider } from "../../src/domain/schemas.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");
const TENANT = "tenant-amc-001";
const COMMUNITY = "community-maple-heights";

const baseRequest: MaintenanceRequest = {
  tenantId: TENANT,
  requestId: "req-routing-001",
  type: "MAINTENANCE",
  category: "PLUMBING",
  status: "VALIDATED",
  submittedByUserId: "user-resident-001",
  submittedForCommunityId: COMMUNITY,
  location: { communityId: COMMUNITY },
  originalMessage: "Water leak",
  originalLanguage: "en",
  urgency: "NORMAL",
  requiresHumanReview: false,
  missingFields: [],
  offerCount: 0,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  version: 0,
};

const worker1: Worker = {
  tenantId: TENANT, workerId: "w1", userId: "u1",
  skills: ["PLUMBING"], authorizedCommunityIds: [COMMUNITY],
  languages: ["en"], active: true, currentLoad: 0,
  createdAt: NOW.toISOString(), version: 0,
};
const worker2: Worker = {
  tenantId: TENANT, workerId: "w2", userId: "u2",
  skills: ["PLUMBING"], authorizedCommunityIds: [COMMUNITY],
  languages: ["en"], active: true, currentLoad: 3,
  createdAt: NOW.toISOString(), version: 0,
};
const workerElectrical: Worker = {
  tenantId: TENANT, workerId: "w3", userId: "u3",
  skills: ["ELECTRICAL"], authorizedCommunityIds: [COMMUNITY],
  languages: ["en"], active: true, currentLoad: 0,
  createdAt: NOW.toISOString(), version: 0,
};
const workerOtherCommunity: Worker = {
  tenantId: TENANT, workerId: "w4", userId: "u4",
  skills: ["PLUMBING"], authorizedCommunityIds: ["other-community"],
  languages: ["en"], active: true, currentLoad: 0,
  createdAt: NOW.toISOString(), version: 0,
};
const inactiveWorker: Worker = {
  tenantId: TENANT, workerId: "w5", userId: "u5",
  skills: ["PLUMBING"], authorizedCommunityIds: [COMMUNITY],
  languages: ["en"], active: false, currentLoad: 0,
  createdAt: NOW.toISOString(), version: 0,
};

const amcProvider: ServiceProvider = {
  tenantId: TENANT, providerId: "p1", name: "AMC Plumber",
  phone: "+91-1", serviceCategories: ["PLUMBING"], languages: ["en"],
  serviceArea: "Koramangala", authorizedCommunityIds: [COMMUNITY],
  source: "AMC_ROSTER", status: "APPROVED", whatsappConsent: true,
  consentRecordedAt: NOW.toISOString(), completedJobCount: 10,
  createdAt: NOW.toISOString(), version: 0,
};
const communityProvider: ServiceProvider = {
  tenantId: TENANT, providerId: "p2", name: "Community Plumber",
  phone: "+91-2", serviceCategories: ["PLUMBING"], languages: ["kn"],
  serviceArea: "Koramangala", authorizedCommunityIds: [COMMUNITY],
  source: "COMMUNITY_CONTRIBUTED", status: "APPROVED", whatsappConsent: true,
  consentRecordedAt: NOW.toISOString(), completedJobCount: 3,
  createdAt: NOW.toISOString(), version: 0,
};
const pendingProvider: ServiceProvider = {
  tenantId: TENANT, providerId: "p3", name: "Pending Plumber",
  phone: "+91-3", serviceCategories: ["PLUMBING"], languages: ["en"],
  serviceArea: "Koramangala", authorizedCommunityIds: [COMMUNITY],
  source: "COMMUNITY_CONTRIBUTED", status: "PENDING_VERIFICATION", whatsappConsent: false,
  completedJobCount: 0, createdAt: NOW.toISOString(), version: 0,
};
const noConsentProvider: ServiceProvider = {
  tenantId: TENANT, providerId: "p4", name: "No-Consent Plumber",
  phone: "+91-4", serviceCategories: ["PLUMBING"], languages: ["en"],
  serviceArea: "Koramangala", authorizedCommunityIds: [COMMUNITY],
  source: "AMC_ROSTER", status: "APPROVED", whatsappConsent: false,
  completedJobCount: 5, createdAt: NOW.toISOString(), version: 0,
};
const temporarilyUnavailableProvider: ServiceProvider = {
  ...amcProvider, providerId: "p5",
  temporarilyUnavailableUntil: "2099-12-31T23:59:59.000Z",
};
const preferredProvider: ServiceProvider = {
  ...communityProvider, providerId: "p6", name: "Preferred Provider",
};

describe("findEligibleWorkers", () => {
  test("returns workers matching skill and community", () => {
    const result = findEligibleWorkers({ request: baseRequest, workers: [worker1, worker2, workerElectrical, workerOtherCommunity] });
    assert.deepEqual(result.map((w) => w.workerId), ["w1", "w2"]);
  });

  test("excludes inactive workers", () => {
    const result = findEligibleWorkers({ request: baseRequest, workers: [inactiveWorker, worker1] });
    assert.deepEqual(result.map((w) => w.workerId), ["w1"]);
  });

  test("sorts by currentLoad ascending (lower load first)", () => {
    const result = findEligibleWorkers({ request: baseRequest, workers: [worker2, worker1] });
    assert.equal(result[0].workerId, "w1"); // load 0 before load 3
  });

  test("returns empty when no workers match", () => {
    const result = findEligibleWorkers({ request: baseRequest, workers: [workerElectrical] });
    assert.equal(result.length, 0);
  });
});

describe("findEligibleProviders", () => {
  test("returns only APPROVED + consenting providers", () => {
    const result = findEligibleProviders({
      request: baseRequest,
      providers: [amcProvider, communityProvider, pendingProvider, noConsentProvider],
      now: NOW,
    });
    assert.deepEqual(result.map((p) => p.providerId).sort(), ["p1", "p2"]);
  });

  test("AMC_ROSTER ranks before COMMUNITY_CONTRIBUTED", () => {
    const result = findEligibleProviders({
      request: baseRequest,
      providers: [communityProvider, amcProvider],
      now: NOW,
    });
    assert.equal(result[0].providerId, "p1"); // AMC first
  });

  test("excludes temporarily unavailable providers", () => {
    const result = findEligibleProviders({
      request: baseRequest,
      providers: [amcProvider, temporarilyUnavailableProvider],
      now: NOW,
    });
    assert.deepEqual(result.map((p) => p.providerId), ["p1"]);
  });

  test("preferred provider appears first when eligible", () => {
    const requestWithPref = { ...baseRequest, preferredProviderId: "p6" };
    const result = findEligibleProviders({
      request: requestWithPref,
      providers: [amcProvider, preferredProvider],
      now: NOW,
    });
    assert.equal(result[0].providerId, "p6");
  });

  test("provider not authorized for community is excluded", () => {
    const otherCommunityProvider: ServiceProvider = {
      ...amcProvider, providerId: "p99",
      authorizedCommunityIds: ["other-community"],
    };
    const result = findEligibleProviders({
      request: baseRequest,
      providers: [otherCommunityProvider],
      now: NOW,
    });
    assert.equal(result.length, 0);
  });

  test("pending provider not in public directory is never routed", () => {
    const result = findEligibleProviders({
      request: baseRequest,
      providers: [pendingProvider],
      now: NOW,
    });
    assert.equal(result.length, 0);
  });
});

describe("selectBestCandidate", () => {
  test("selects worker over provider (on-staff first)", () => {
    const candidate = selectBestCandidate({
      request: baseRequest,
      workers: [worker1],
      providers: [amcProvider],
      now: NOW,
    });
    assert.ok(candidate);
    assert.equal(candidate.kind, "WORKER");
  });

  test("falls back to provider when no workers available", () => {
    const candidate = selectBestCandidate({
      request: baseRequest,
      workers: [],
      providers: [amcProvider],
      now: NOW,
    });
    assert.ok(candidate);
    assert.equal(candidate.kind, "PROVIDER");
  });

  test("returns undefined when nobody is available", () => {
    const candidate = selectBestCandidate({
      request: baseRequest,
      workers: [],
      providers: [pendingProvider],
      now: NOW,
    });
    assert.equal(candidate, undefined);
  });

  test("excludes previously-rejected workers", () => {
    const candidate = selectBestCandidate({
      request: baseRequest,
      workers: [worker1],
      providers: [amcProvider],
      now: NOW,
      excludeWorkerIds: ["w1"],
    });
    assert.ok(candidate);
    assert.equal(candidate.kind, "PROVIDER"); // worker excluded, falls to provider
  });
});
