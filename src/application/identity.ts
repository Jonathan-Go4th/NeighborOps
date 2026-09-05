import type { BlocksContext } from "@aws-blocks/core";
import type { User, MaintenanceRequest } from "../domain/schemas.js";
import { auth, identities, usersTable, communities, workersTable } from "../adapters/blocks/resources.js";

export async function resolveUser(context: BlocksContext): Promise<User> {
  const session = await auth.requireAuth(context);
  const binding = await identities.get({ authUserId: session.userId });
  if (!binding) {
    throw new Error("Account has no community access. Ask the local operator to run npm run setup:local and use a provisioned demo account.");
  }
  const user = await usersTable.get({ tenantId: binding.tenantId, userId: binding.userId });
  if (!user || !user.active) throw new Error("User profile is missing or inactive");
  return user;
}

export async function requireCommunity(user: User, communityId: string): Promise<void> {
  if (!await communities.get({ tenantId: user.tenantId, communityId })) {
    throw new Error("Community access denied");
  }
  if (["AMC_MANAGER", "PLATFORM_ADMIN"].includes(user.role)) return;
  // Delegate grants need expiry/revocation enforcement; no implicit access.
  if (user.role === "TRUSTED_DELEGATE") throw new Error("Delegate access requires a verified grant");
  if (user.role === "WORKER") {
    for await (const worker of workersTable.query({ where: { tenantId: { equals: user.tenantId } } })) {
      if (worker.userId === user.userId && worker.active && worker.authorizedCommunityIds.includes(communityId)) return;
    }
  } else if (user.communityId === communityId) return;
  throw new Error("Community access denied");
}

export async function canReadRequest(user: User, request: MaintenanceRequest): Promise<boolean> {
  if (request.tenantId !== user.tenantId) return false;
  if (user.role === "RESIDENT") return request.submittedByUserId === user.userId && request.submittedForCommunityId === user.communityId;
  if (["AMC_MANAGER", "PLATFORM_ADMIN", "ASSOCIATION_REVIEWER"].includes(user.role)) return true;
  if (user.role === "WORKER" && request.assignedWorkerId && request.type === "MAINTENANCE") {
    const worker = await workersTable.get({ tenantId: user.tenantId, workerId: request.assignedWorkerId });
    return !!worker?.active && worker.userId === user.userId;
  }
  return false;
}
