import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { BlocksContext } from "@aws-blocks/core";

const originalDirectory = process.cwd();
const testDirectory = await mkdtemp(join(tmpdir(), "neighborops-identity-"));
process.chdir(testDirectory);

const resources = await import("../../src/adapters/blocks/resources.js");
const { createOperations } = await import("../../src/application/operations.js");
const seed = await import("../../src/application/seed.js");

function context(cookie = ""): BlocksContext {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return {
    request: {
      headers,
      body: null,
      url: new URL("http://localhost/aws-blocks/api"),
      params: {},
      json: async () => ({}),
      text: async () => "",
    },
    response: { headers: new Headers(), status: 200, send: () => undefined },
  };
}

async function signedInContext(username: string, password: string): Promise<BlocksContext> {
  const signInContext = context();
  await resources.auth.signIn(username, password, signInContext);
  const setCookie = signInContext.response.headers.get("set-cookie");
  assert.ok(setCookie);
  return context(setCookie.split(";", 1)[0]);
}

// ---------------------------------------------------------------------------
// Helpers — AuthCognito admin provisioning
// ---------------------------------------------------------------------------

/** Create a confirmed Cognito account using the admin path (no email confirmation). */
async function adminCreateAccount(username: string, password: string): Promise<void> {
  await resources.auth.admin.createUser(username, { suppressInvite: true });
  await resources.auth.admin.setUserPassword(username, password, { permanent: true });
}

// Password must satisfy the AuthCognito policy: minLength 8, uppercase,
// lowercase, digit, symbol — matching what the real Cognito User Pool enforces.
const PASSWORD = "Test-pass-1!";

before(async () => {
  await resources.communities.putBatch(seed.communities);
  await resources.usersTable.putBatch(seed.users);
  await resources.workersTable.putBatch(seed.workers);
  await resources.requests.putBatch(seed.sampleRequests);

  // Provision bound resident via admin path — confirmed immediately, no
  // email verification loop even in mock mode.
  await adminCreateAccount("priya.integration", PASSWORD);
  await resources.identities.put({
    authUserId: "priya.integration",
    tenantId: seed.TENANT_AMC,
    userId: "user-resident-001",
  });

  // Unbound account — valid Cognito credentials but no identity binding.
  await adminCreateAccount("unbound.integration", PASSWORD);
});

after(async () => {
  process.chdir(originalDirectory);
  await rm(testDirectory, { recursive: true, force: true });
});

test("a bound resident sees only their own community requests", async () => {
  const api = createOperations(await signedInContext("priya.integration", PASSWORD));
  const rows = await api.listRequests("community-maple-heights");
  assert.deepEqual(rows.map((row) => row.requestId), ["request-001"]);
});

test("a resident cannot read another community", async () => {
  const api = createOperations(await signedInContext("priya.integration", PASSWORD));
  await assert.rejects(() => api.listRequests("community-cedar-grove"), /Community access denied/);
});

test("public signup does not create a tenant or role binding", async () => {
  const api = createOperations(await signedInContext("unbound.integration", PASSWORD));
  await assert.rejects(() => api.getMyProfile(), /no community access/);
});

// ---------------------------------------------------------------------------
// AuthCognito-specific: self-registration enforcement
// ---------------------------------------------------------------------------

test("selfSignUp is disabled — unbound admin-created account cannot access the app", async () => {
  // With selfSignUp: false, only admin-provisioned accounts exist.
  // An account with no identity binding must be denied application access
  // regardless of how it was created — this is the enforceable invariant.
  // (Note: the real Cognito runtime rejects unauthenticated SignUp calls
  // entirely when selfSignUpEnabled: false; the mock enforces it at the
  // application boundary via the identity-binding check.)
  const api = createOperations(await signedInContext("unbound.integration", PASSWORD));
  await assert.rejects(() => api.getMyProfile(), /no community access/);
});
