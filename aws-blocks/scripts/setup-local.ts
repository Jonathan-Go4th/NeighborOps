import {
  auth,
  communities as communitiesTable,
  identities,
  providers as providersTable,
  requests,
  usersTable,
  workersTable,
} from "../../src/adapters/blocks/resources.js";
import {
  communities,
  providers,
  sampleRequests,
  users,
  workers,
} from "../../src/application/seed.js";

const password = process.env.NEIGHBOROPS_DEMO_PASSWORD ?? "NeighborOpsDemo2026!";

// Map from application userId → Cognito username (login handle).
// AuthCognito.requireAuth returns { userId: username }, so the identity
// binding must use the Cognito username as authUserId — same as AuthBasic.
const loginByProfile = new Map([
  ["user-resident-001", "priya.demo"],
  ["user-resident-002", "ravi.demo"],
  ["user-worker-001",   "suresh.demo"],
  ["user-worker-002",   "lakshmi.demo"],
  ["user-manager-001",  "manager.demo"],
  ["user-reviewer-001", "reviewer.demo"],
  ["user-guard-001",    "guard.demo"],
]);

await communitiesTable.putBatch(communities);
await usersTable.putBatch(users);
await workersTable.putBatch(workers);
await providersTable.putBatch(providers);
await requests.putBatch(sampleRequests);

for (const user of users) {
  const authUsername = loginByProfile.get(user.userId);
  if (!authUsername) continue;

  const existingBinding = await identities.get({ authUserId: authUsername });
  if (!existingBinding) {
    // AuthCognito: admin.createUser creates a confirmed account (no email
    // verification loop). We then set a permanent password so the user can
    // sign in immediately with the demo password.
    //
    // On AWS this calls AdminCreateUser + AdminSetUserPassword against the
    // real Cognito User Pool — no manual confirmation step required.
    try {
      await auth.admin.createUser(authUsername, { suppressInvite: true });
      await auth.admin.setUserPassword(authUsername, password, { permanent: true });
    } catch (error) {
      // If the account already exists (re-run of setup), skip creation.
      // setUserPassword is still safe to re-run as it is idempotent.
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("already exists") && !msg.includes("UserAlreadyExists")) {
        throw new Error(
          `Cannot provision ${authUsername}: ${msg}`,
          { cause: error },
        );
      }
      // Account exists — ensure the password is current.
      await auth.admin.setUserPassword(authUsername, password, { permanent: true });
    }

    await identities.put(
      { authUserId: authUsername, tenantId: user.tenantId, userId: user.userId },
      { ifNotExists: true },
    );
  }
}

console.log("NeighborOps local data and trusted demo accounts are ready.");
console.log(`Demo password: ${password}`);
console.log("Resident login: priya.demo");
console.log("Other logins: ravi.demo, suresh.demo, lakshmi.demo, manager.demo, reviewer.demo, guard.demo");
