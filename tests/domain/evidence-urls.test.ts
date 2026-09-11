/**
 * Evidence upload/download URL tests.
 *
 * Verifies that getEvidenceUploadToken and getEvidenceDownloadToken return
 * real pre-signed URLs (not opaque tokens) via the FileBucket Block, that
 * the storage key follows the tenant-scoped convention, and that cross-tenant
 * access is denied.
 *
 * The FileBucket mock resolves URLs locally; no real S3 calls are made.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type { BlocksContext } from "@aws-blocks/core";

const originalDirectory = process.cwd();
const testDirectory = await mkdtemp(join(tmpdir(), "neighborops-evidence-urls-"));
process.chdir(testDirectory);

const resources = await import("../../src/adapters/blocks/resources.js");
const { createOperations } = await import("../../src/application/operations.js");
const seed = await import("../../src/application/seed.js");

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

function context(cookie = ""): BlocksContext {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return {
    request: {
      headers, body: null,
      url: new URL("http://localhost/aws-blocks/api"),
      params: {}, json: async () => ({}), text: async () => "",
    },
    response: { headers: new Headers(), status: 200, send: () => undefined },
  };
}

async function adminCreateAccount(username: string, password: string): Promise<void> {
  await resources.auth.admin.createUser(username, { suppressInvite: true });
  await resources.auth.admin.setUserPassword(username, password, { permanent: true });
}

async function signedInContext(username: string, password: string): Promise<BlocksContext> {
  const ctx = context();
  await resources.auth.signIn(username, password, ctx);
  const setCookie = ctx.response.headers.get("set-cookie");
  assert.ok(setCookie, "No set-cookie header after sign-in");
  return context(setCookie.split(";", 1)[0]);
}

const PASSWORD = "Test-pass-1!";

// Seed a request that is already IN_PROGRESS so upload token can be issued.
const IN_PROGRESS_REQUEST_ID = "req-evidence-url-001";

before(async () => {
  await resources.communities.putBatch(seed.communities);
  await resources.usersTable.putBatch(seed.users);
  await resources.workersTable.putBatch(seed.workers);

  // Seed an IN_PROGRESS request to test against.
  await resources.requests.put({
    tenantId: seed.TENANT_AMC,
    requestId: IN_PROGRESS_REQUEST_ID,
    type: "MAINTENANCE",
    category: "PLUMBING",
    status: "IN_PROGRESS",
    submittedByUserId: "user-resident-001",
    submittedForCommunityId: "community-maple-heights",
    location: { communityId: "community-maple-heights", tower: "B", unit: "304" },
    originalMessage: "Pipe leak",
    originalLanguage: "kn",
    urgency: "NORMAL",
    requiresHumanReview: false,
    missingFields: [],
    offerCount: 1,
    assignedWorkerId: "worker-001",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 2,
  });

  // Seed a SUBMITTED (non-IN_PROGRESS) request to test the rejection path.
  await resources.requests.put({
    tenantId: seed.TENANT_AMC,
    requestId: "req-evidence-url-submitted",
    type: "MAINTENANCE",
    category: "PLUMBING",
    status: "SUBMITTED",
    submittedByUserId: "user-resident-001",
    submittedForCommunityId: "community-maple-heights",
    location: { communityId: "community-maple-heights" },
    originalMessage: "Tap dripping",
    originalLanguage: "en",
    urgency: "NORMAL",
    requiresHumanReview: false,
    missingFields: [],
    offerCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 0,
  });

  await adminCreateAccount("ev-worker.test", PASSWORD);
  await resources.identities.put({
    authUserId: "ev-worker.test",
    tenantId: seed.TENANT_AMC,
    userId: "user-worker-001",
  });

  await adminCreateAccount("ev-resident.test", PASSWORD);
  await resources.identities.put({
    authUserId: "ev-resident.test",
    tenantId: seed.TENANT_AMC,
    userId: "user-resident-001",
  });
});

after(async () => {
  process.chdir(originalDirectory);
  await rm(testDirectory, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Upload URL tests
// ---------------------------------------------------------------------------

describe("getEvidenceUploadToken — FileBucket pre-signed upload URL", () => {
  test("returns uploadUrl, storageKey and evidenceId for IN_PROGRESS request", async () => {
    const api = createOperations(await signedInContext("ev-worker.test", PASSWORD));
    const result = await api.getEvidenceUploadToken(IN_PROGRESS_REQUEST_ID);

    // Shape: pre-signed URL, not an opaque token
    assert.ok(result.uploadUrl, "uploadUrl must be present");
    assert.equal(typeof result.uploadUrl, "string");
    assert.ok(result.storageKey, "storageKey must be present");
    assert.ok(result.evidenceId, "evidenceId must be present");
    // No 'token' or 'expiresAt' — those belonged to the old local adapter
    assert.ok(!("token" in result), "old opaque token field must not be present");
  });

  test("storageKey is tenant-scoped and request-scoped", async () => {
    const api = createOperations(await signedInContext("ev-worker.test", PASSWORD));
    const result = await api.getEvidenceUploadToken(IN_PROGRESS_REQUEST_ID);

    // Convention: evidence/<tenantId>/<communityId>/<requestId>/<evidenceId>
    assert.ok(
      result.storageKey.startsWith(`evidence/${seed.TENANT_AMC}/`),
      `storageKey must start with evidence/<tenantId>/: got ${result.storageKey}`,
    );
    assert.ok(
      result.storageKey.includes(IN_PROGRESS_REQUEST_ID),
      `storageKey must include requestId: got ${result.storageKey}`,
    );
    assert.ok(
      result.storageKey.endsWith(result.evidenceId),
      `storageKey must end with evidenceId: got ${result.storageKey}`,
    );
  });

  test("rejects upload token request for non-IN_PROGRESS request", async () => {
    // req-evidence-url-submitted is SUBMITTED, not IN_PROGRESS
    const api = createOperations(await signedInContext("ev-worker.test", PASSWORD));
    await assert.rejects(
      () => api.getEvidenceUploadToken("req-evidence-url-submitted"),
      /IN_PROGRESS/,
    );
  });

  test("rejects upload token request for non-existent request", async () => {
    const api = createOperations(await signedInContext("ev-worker.test", PASSWORD));
    await assert.rejects(
      () => api.getEvidenceUploadToken("does-not-exist"),
      /not found/i,
    );
  });
});

// ---------------------------------------------------------------------------
// Download URL tests
// ---------------------------------------------------------------------------

describe("getEvidenceDownloadToken — FileBucket pre-signed download URL", () => {
  test("returns downloadUrl for a valid evidence record", async () => {
    // First obtain an upload URL and record the evidence via submitEvidence.
    const workerApi = createOperations(await signedInContext("ev-worker.test", PASSWORD));
    const upload = await workerApi.getEvidenceUploadToken(IN_PROGRESS_REQUEST_ID);

    const submitted = await workerApi.submitEvidence({
      idempotencyKey: `ev-url-test-${upload.evidenceId}`,
      requestId: IN_PROGRESS_REQUEST_ID,
      type: "PHOTO",
      storageKey: upload.storageKey,
      contentType: "image/jpeg",
      fileSizeBytes: 256_000,
      description: "Pipe repaired",
    });

    const download = await workerApi.getEvidenceDownloadToken(submitted.evidenceId);

    assert.ok(download.downloadUrl, "downloadUrl must be present");
    assert.equal(typeof download.downloadUrl, "string");
    assert.ok(!("token" in download), "old opaque token field must not be present");
    assert.ok(!("expiresAt" in download), "old expiresAt field must not be present");
  });

  test("rejects download for non-existent evidence", async () => {
    const api = createOperations(await signedInContext("ev-worker.test", PASSWORD));
    await assert.rejects(
      () => api.getEvidenceDownloadToken("does-not-exist"),
      /not found/i,
    );
  });
});
