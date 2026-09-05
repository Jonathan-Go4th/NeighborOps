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

const loginByProfile = new Map([
  ["user-resident-001", "priya.demo"],
  ["user-resident-002", "ravi.demo"],
  ["user-worker-001", "suresh.demo"],
  ["user-worker-002", "lakshmi.demo"],
  ["user-manager-001", "manager.demo"],
  ["user-reviewer-001", "reviewer.demo"],
  ["user-guard-001", "guard.demo"],
]);

await communitiesTable.putBatch(communities);
await usersTable.putBatch(users);
await workersTable.putBatch(workers);
await providersTable.putBatch(providers);
await requests.putBatch(sampleRequests);

for (const user of users) {
  const authUserId = loginByProfile.get(user.userId);
  if (!authUserId) continue;

  const existingBinding = await identities.get({ authUserId });
  if (!existingBinding) {
    try {
      await auth.signUp(authUserId, password);
    } catch (error) {
      throw new Error(
        `Cannot provision ${authUserId}: that authentication account already exists without a trusted profile binding. Choose a fresh local data directory or remove the untrusted account before retrying.`,
        { cause: error },
      );
    }
    await identities.put(
      { authUserId, tenantId: user.tenantId, userId: user.userId },
      { ifNotExists: true },
    );
  }
}

console.log("NeighborOps local data and trusted demo accounts are ready.");
console.log(`Demo password: ${password}`);
console.log("Resident login: priya.demo");
console.log("Other logins: ravi.demo, suresh.demo, lakshmi.demo, manager.demo, reviewer.demo, guard.demo");

