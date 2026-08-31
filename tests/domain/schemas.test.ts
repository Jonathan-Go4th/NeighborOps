import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  CommunitySchema,
  UserSchema,
  ServiceProviderSchema,
  MaintenanceRequestSchema,
  CreateRequestCommandSchema,
  ContributeProviderCommandSchema,
  ReviewProviderCommandSchema,
  AssignmentSchema,
} from "../../src/domain/schemas.js";

const NOW = "2026-08-31T10:00:00.000Z";

describe("schemas", () => {
  // ---------------------------------------------------------------------------
  // Community
  // ---------------------------------------------------------------------------

  test("valid community passes validation", () => {
    const result = CommunitySchema.safeParse({
      tenantId: "t1",
      communityId: "c1",
      name: "Maple Heights",
      address: "15th Cross",
      city: "Bengaluru",
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, true);
  });

  test("community without required city fails", () => {
    const result = CommunitySchema.safeParse({
      tenantId: "t1",
      communityId: "c1",
      name: "Maple Heights",
      address: "15th Cross",
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, false);
  });

  // ---------------------------------------------------------------------------
  // User
  // ---------------------------------------------------------------------------

  test("valid user passes with defaults applied", () => {
    const result = UserSchema.safeParse({
      tenantId: "t1",
      userId: "u1",
      username: "priya",
      displayName: "Priya",
      role: "RESIDENT",
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.active, true);
      assert.equal(result.data.language, "en");
    }
  });

  test("user with invalid role fails", () => {
    const result = UserSchema.safeParse({
      tenantId: "t1",
      userId: "u1",
      username: "priya",
      displayName: "Priya",
      role: "SUPERUSER",
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, false);
  });

  // ---------------------------------------------------------------------------
  // ServiceProvider
  // ---------------------------------------------------------------------------

  test("approved provider with consent passes", () => {
    const result = ServiceProviderSchema.safeParse({
      tenantId: "t1",
      providerId: "p1",
      name: "Suresh Plumbing",
      phone: "+91987654",
      serviceCategories: ["PLUMBING"],
      languages: ["hi"],
      serviceArea: "Koramangala",
      authorizedCommunityIds: ["c1"],
      source: "AMC_ROSTER",
      status: "APPROVED",
      whatsappConsent: true,
      completedJobCount: 5,
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, true);
  });

  test("provider with empty serviceCategories fails", () => {
    const result = ServiceProviderSchema.safeParse({
      tenantId: "t1",
      providerId: "p1",
      name: "Test",
      phone: "+91987654",
      serviceCategories: [],
      languages: ["en"],
      serviceArea: "X",
      authorizedCommunityIds: ["c1"],
      source: "COMMUNITY_CONTRIBUTED",
      status: "PENDING_VERIFICATION",
      whatsappConsent: false,
      completedJobCount: 0,
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, false);
  });

  test("provider with invalid status fails", () => {
    const result = ServiceProviderSchema.safeParse({
      tenantId: "t1",
      providerId: "p1",
      name: "Test",
      phone: "+91987654",
      serviceCategories: ["PLUMBING"],
      languages: ["en"],
      serviceArea: "X",
      authorizedCommunityIds: ["c1"],
      source: "AMC_ROSTER",
      status: "UNREVIEWED",
      whatsappConsent: false,
      completedJobCount: 0,
      createdAt: NOW,
      version: 0,
    });
    assert.equal(result.success, false);
  });

  // ---------------------------------------------------------------------------
  // MaintenanceRequest
  // ---------------------------------------------------------------------------

  test("valid maintenance request passes", () => {
    const result = MaintenanceRequestSchema.safeParse({
      tenantId: "t1",
      requestId: "r1",
      type: "MAINTENANCE",
      category: "PLUMBING",
      status: "SUBMITTED",
      submittedByUserId: "u1",
      submittedForCommunityId: "c1",
      location: { communityId: "c1" },
      originalMessage: "Pipe leak",
      originalLanguage: "en",
      requiresHumanReview: false,
      missingFields: [],
      offerCount: 0,
      createdAt: NOW,
      updatedAt: NOW,
      version: 0,
    });
    assert.equal(result.success, true);
  });

  test("request with invalid status fails", () => {
    const result = MaintenanceRequestSchema.safeParse({
      tenantId: "t1",
      requestId: "r1",
      type: "MAINTENANCE",
      status: "PENDING",
      submittedByUserId: "u1",
      submittedForCommunityId: "c1",
      location: { communityId: "c1" },
      originalMessage: "Pipe leak",
      originalLanguage: "en",
      requiresHumanReview: false,
      missingFields: [],
      offerCount: 0,
      createdAt: NOW,
      updatedAt: NOW,
      version: 0,
    });
    assert.equal(result.success, false);
  });

  // ---------------------------------------------------------------------------
  // Command schemas
  // ---------------------------------------------------------------------------

  test("CreateRequestCommand validates correctly", () => {
    const result = CreateRequestCommandSchema.safeParse({
      idempotencyKey: "idem-001",
      type: "MAINTENANCE",
      category: "PLUMBING",
      location: { communityId: "c1", description: "Tower B lift" },
      originalMessage: "Water leak",
      originalLanguage: "en",
    });
    assert.equal(result.success, true);
  });

  test("CreateRequestCommand with empty message fails", () => {
    const result = CreateRequestCommandSchema.safeParse({
      idempotencyKey: "idem-001",
      type: "MAINTENANCE",
      location: { communityId: "c1" },
      originalMessage: "",
      originalLanguage: "en",
    });
    assert.equal(result.success, false);
  });

  test("ContributeProviderCommand validates correctly", () => {
    const result = ContributeProviderCommandSchema.safeParse({
      idempotencyKey: "idem-002",
      name: "Ravi Plumber",
      phone: "+91987",
      serviceCategories: ["PLUMBING"],
      languages: ["kn"],
      serviceArea: "HSR Layout",
      authorizedCommunityIds: ["c1"],
    });
    assert.equal(result.success, true);
  });

  test("ReviewProviderCommand APPROVE validates correctly", () => {
    const result = ReviewProviderCommandSchema.safeParse({
      idempotencyKey: "idem-003",
      providerId: "p1",
      decision: "APPROVE",
      whatsappConsent: true,
    });
    assert.equal(result.success, true);
  });

  test("ReviewProviderCommand invalid decision fails", () => {
    const result = ReviewProviderCommandSchema.safeParse({
      idempotencyKey: "idem-004",
      providerId: "p1",
      decision: "MAYBE",
    });
    assert.equal(result.success, false);
  });

  // ---------------------------------------------------------------------------
  // Timestamp validation
  // ---------------------------------------------------------------------------

  test("invalid timestamp fails", () => {
    const result = MaintenanceRequestSchema.safeParse({
      tenantId: "t1",
      requestId: "r1",
      type: "MAINTENANCE",
      status: "SUBMITTED",
      submittedByUserId: "u1",
      submittedForCommunityId: "c1",
      location: { communityId: "c1" },
      originalMessage: "Pipe leak",
      originalLanguage: "en",
      requiresHumanReview: false,
      missingFields: [],
      offerCount: 0,
      createdAt: "not-a-date",
      updatedAt: NOW,
      version: 0,
    });
    assert.equal(result.success, false);
  });

  // ---------------------------------------------------------------------------
  // Idempotency key
  // ---------------------------------------------------------------------------

  test("idempotency key too long (>128 chars) fails ContributeProviderCommand", () => {
    const result = ContributeProviderCommandSchema.safeParse({
      idempotencyKey: "x".repeat(129),
      name: "Test",
      phone: "+91987",
      serviceCategories: ["PLUMBING"],
      languages: ["en"],
      serviceArea: "X",
      authorizedCommunityIds: ["c1"],
    });
    assert.equal(result.success, false);
  });
});
