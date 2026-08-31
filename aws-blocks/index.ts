import { Scope, ApiNamespace, AuthBasic, DistributedTable } from "@aws-blocks/blocks";
import { z } from "zod";
import {
  MaintenanceRequestSchema,
  ServiceProviderSchema,
  CommunitySchema,
  UserSchema,
  WorkerSchema,
  AssignmentSchema,
  AuditEventSchema,
  ApprovalSchema,
  GatePassSchema,
  EvidenceSchema,
  type Role,
} from "../src/domain/schemas.js";
import {
  buildNewRequest,
  transitionRequest,
} from "../src/application/requests.js";
import {
  buildPendingProvider,
  applyProviderReview,
} from "../src/application/providers.js";
import {
  requireSameTenant,
  isProviderEligibleForRouting,
} from "../src/domain/authorization.js";
import type { RequestEvent } from "../src/domain/state-machine.js";

const scope = new Scope("neighborops");

// ---------------------------------------------------------------------------
// Authentication — AuthBasic for Stage 1
// Swap to AuthCognito in Stage 3 deployment without changing business logic.
// ---------------------------------------------------------------------------

const auth = new AuthBasic(scope, "auth", {
  passwordPolicy: { minLength: 8 },
});

export const authApi = auth.createApi();

// ---------------------------------------------------------------------------
// DistributedTables — one per entity
// Local: in-memory mock persisted to .bb-data/
// AWS (Stage 3+): DynamoDB with the same composite keys
// ---------------------------------------------------------------------------

const requests = new DistributedTable(scope, "requests", {
  schema: MaintenanceRequestSchema,
  key: { partitionKey: "tenantId", sortKey: "requestId" },
});

const providers = new DistributedTable(scope, "providers", {
  schema: ServiceProviderSchema,
  key: { partitionKey: "tenantId", sortKey: "providerId" },
});

const communities = new DistributedTable(scope, "communities", {
  schema: CommunitySchema,
  key: { partitionKey: "tenantId", sortKey: "communityId" },
});

const usersTable = new DistributedTable(scope, "users", {
  schema: UserSchema,
  key: { partitionKey: "tenantId", sortKey: "userId" },
});

const workersTable = new DistributedTable(scope, "workers", {
  schema: WorkerSchema,
  key: { partitionKey: "tenantId", sortKey: "workerId" },
});

const assignments = new DistributedTable(scope, "assignments", {
  schema: AssignmentSchema,
  key: { partitionKey: "tenantId", sortKey: "assignmentId" },
});

const approvals = new DistributedTable(scope, "approvals", {
  schema: ApprovalSchema,
  key: { partitionKey: "tenantId", sortKey: "approvalId" },
});

const gatePasses = new DistributedTable(scope, "gate-passes", {
  schema: GatePassSchema,
  key: { partitionKey: "tenantId", sortKey: "passId" },
});

const evidence = new DistributedTable(scope, "evidence", {
  schema: EvidenceSchema,
  key: { partitionKey: "tenantId", sortKey: "evidenceId" },
});

const auditEvents = new DistributedTable(scope, "audit-events", {
  schema: AuditEventSchema,
  key: { partitionKey: "tenantId", sortKey: "eventId" },
});

// ---------------------------------------------------------------------------
// API — typed endpoints
// Security: every method resolves tenantId and role from the session.
// Client-supplied tenantId values are never trusted.
// ---------------------------------------------------------------------------

export const api = new ApiNamespace(scope, "api", (context) => ({
  // -------------------------------------------------------------------------
  // Requests
  // -------------------------------------------------------------------------

  async createRequest(input: {
    idempotencyKey: string;
    type: string;
    category?: string;
    location: { communityId: string; tower?: string; floor?: number; unit?: string; description?: string };
    originalMessage: string;
    originalLanguage: string;
    urgency?: string;
    preferredProviderId?: string;
  }) {
    const session = await auth.requireAuth(context);
    // Resolve tenant and role from server-side records — never from input
    const userRecord = await Array.fromAsync(
      usersTable.query({ where: { username: { equals: session.username } } }),
    );
    if (userRecord.length === 0) throw new Error("User profile not found");
    const user = userRecord[0]!;
    const tenantId = user.tenantId;
    const role = user.role as Role;

    const newReq = buildNewRequest({
      tenantId,
      actorUserId: user.userId,
      actorRole: role,
      communityId: user.communityId ?? input.location.communityId,
      command: {
        idempotencyKey: input.idempotencyKey,
        type: input.type as any,
        category: input.category as any,
        location: input.location as any,
        originalMessage: input.originalMessage,
        originalLanguage: input.originalLanguage as any,
        urgency: (input.urgency ?? "NORMAL") as any,
        preferredProviderId: input.preferredProviderId,
      },
      now: new Date(),
    });

    await requests.put(newReq);
    return { requestId: newReq.requestId, status: newReq.status };
  },

  async getRequest(requestId: string) {
    const session = await auth.requireAuth(context);
    const userRecord = await Array.fromAsync(
      usersTable.query({ where: { username: { equals: session.username } } }),
    );
    if (userRecord.length === 0) throw new Error("User profile not found");
    const user = userRecord[0]!;

    const found = await Array.fromAsync(
      requests.query({ where: { tenantId: { equals: user.tenantId }, requestId: { equals: requestId } } }),
    );
    if (found.length === 0) throw new Error("Request not found");
    requireSameTenant(user.tenantId, found[0]!.tenantId, "request");
    return found[0]!;
  },

  async listRequests(communityId: string) {
    const session = await auth.requireAuth(context);
    const userRecord = await Array.fromAsync(
      usersTable.query({ where: { username: { equals: session.username } } }),
    );
    if (userRecord.length === 0) throw new Error("User profile not found");
    const user = userRecord[0]!;

    return await Array.fromAsync(
      requests.query({
        where: {
          tenantId: { equals: user.tenantId },
          submittedForCommunityId: { equals: communityId },
        },
      }),
    );
  },

  // -------------------------------------------------------------------------
  // Provider contribution and verification
  // -------------------------------------------------------------------------

  async contributeProvider(input: {
    idempotencyKey: string;
    name: string;
    phone: string;
    whatsappNumber?: string;
    serviceCategories: string[];
    languages: string[];
    serviceArea: string;
    authorizedCommunityIds: string[];
  }) {
    const session = await auth.requireAuth(context);
    const userRecord = await Array.fromAsync(
      usersTable.query({ where: { username: { equals: session.username } } }),
    );
    if (userRecord.length === 0) throw new Error("User profile not found");
    const user = userRecord[0]!;

    const provider = buildPendingProvider({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorRole: user.role as Role,
      command: {
        idempotencyKey: input.idempotencyKey,
        name: input.name,
        phone: input.phone,
        whatsappNumber: input.whatsappNumber,
        serviceCategories: input.serviceCategories as any,
        languages: input.languages as any,
        serviceArea: input.serviceArea,
        authorizedCommunityIds: input.authorizedCommunityIds,
      },
      now: new Date(),
    });

    await providers.put(provider);
    return { providerId: provider.providerId, status: provider.status };
  },

  async reviewProvider(input: {
    idempotencyKey: string;
    providerId: string;
    decision: "APPROVE" | "REJECT";
    rejectionReason?: string;
    whatsappConsent?: boolean;
  }) {
    const session = await auth.requireAuth(context);
    const userRecord = await Array.fromAsync(
      usersTable.query({ where: { username: { equals: session.username } } }),
    );
    if (userRecord.length === 0) throw new Error("User profile not found");
    const user = userRecord[0]!;

    const found = await Array.fromAsync(
      providers.query({
        where: {
          tenantId: { equals: user.tenantId },
          providerId: { equals: input.providerId },
        },
      }),
    );
    if (found.length === 0) throw new Error("Provider not found");
    requireSameTenant(user.tenantId, found[0]!.tenantId, "provider");

    const updated = applyProviderReview({
      provider: found[0]!,
      actorUserId: user.userId,
      actorRole: user.role as Role,
      command: {
        idempotencyKey: input.idempotencyKey,
        providerId: input.providerId,
        decision: input.decision,
        rejectionReason: input.rejectionReason,
        whatsappConsent: input.whatsappConsent,
      },
      now: new Date(),
    });

    await providers.put(updated, { ifValueEquals: { key: "version", value: found[0]!.version } });
    return { providerId: updated.providerId, status: updated.status };
  },

  async listEligibleProviders(communityId: string, category: string) {
    const session = await auth.requireAuth(context);
    const userRecord = await Array.fromAsync(
      usersTable.query({ where: { username: { equals: session.username } } }),
    );
    if (userRecord.length === 0) throw new Error("User profile not found");
    const user = userRecord[0]!;

    const all = await Array.fromAsync(
      providers.query({ where: { tenantId: { equals: user.tenantId } } }),
    );

    // Deterministic filter — never bypass with agent reasoning
    return all.filter(
      (p) =>
        isProviderEligibleForRouting(p) &&
        p.authorizedCommunityIds.includes(communityId) &&
        p.serviceCategories.includes(category as any),
    );
  },
}));
