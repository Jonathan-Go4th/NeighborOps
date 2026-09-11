import { Scope, AuthCognito, DistributedTable, FileBucket } from "@aws-blocks/blocks";
import type { StandardSchemaV1 } from "@standard-schema/spec";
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
  IdentityBindingSchema,
  NotificationSchema,
  DigestSchema,
  AgentTurnSchema,
  type MaintenanceRequest,
  type ServiceProvider,
  type Community,
  type User,
  type Worker,
  type Assignment,
  type AuditEvent,
  type Approval,
  type GatePass,
  type Evidence,
  type IdentityBinding,
  type Notification,
  type Digest,
  type AgentTurn,
} from "../../domain/schemas.js";

// Zod defaults make its input type wider than its validated output. Tables store
// and return the validated output shape.
const outputSchema = <T>(schema: unknown) => schema as StandardSchemaV1<T>;

export const scope = new Scope("neighborops");

// ---------------------------------------------------------------------------
// Authentication — AuthCognito for Stage 3+ deployment.
// Locally: in-process mock with the same API surface (no real Cognito calls).
// On AWS: provisions a Cognito User Pool in us-east-1 via the CDK stack.
//
// selfSignUp: false  — all accounts are admin-provisioned; residents cannot
//                      self-register, preventing unbound accounts.
// admin: { actions: ['lifecycle'] }
//                   — enables auth.admin.createUser() and setUserPassword()
//                      used by setup-local.ts and the CI seed helper.
// signInWith: 'username'
//                   — demo logins are username.demo strings, not emails.
// ---------------------------------------------------------------------------

export const auth = new AuthCognito(scope, "auth", {
  passwordPolicy: {
    minLength: 8,
    requireUppercase: true,
    requireLowercase: true,
    requireDigits: true,
    requireSymbols: true,
  },
  selfSignUp: false,
  admin: { actions: ["lifecycle"] } as const,
  signInWith: "username",
} as const);

export const authApi = auth.createApi();

// ---------------------------------------------------------------------------
// DistributedTables — one per entity
// Local: in-memory mock persisted to .bb-data/
// AWS (Stage 3+): DynamoDB with the same composite keys
// ---------------------------------------------------------------------------

export const requests = new DistributedTable<MaintenanceRequest, { partitionKey: "tenantId"; sortKey: "requestId" }>(scope, "requests", {
  schema: outputSchema<MaintenanceRequest>(MaintenanceRequestSchema),
  key: { partitionKey: "tenantId", sortKey: "requestId" } as const,
});

export const providers = new DistributedTable<ServiceProvider, { partitionKey: "tenantId"; sortKey: "providerId" }>(scope, "providers", {
  schema: outputSchema<ServiceProvider>(ServiceProviderSchema),
  key: { partitionKey: "tenantId", sortKey: "providerId" } as const,
});

export const communities = new DistributedTable<Community, { partitionKey: "tenantId"; sortKey: "communityId" }>(scope, "communities", {
  schema: outputSchema<Community>(CommunitySchema),
  key: { partitionKey: "tenantId", sortKey: "communityId" } as const,
});

export const usersTable = new DistributedTable<User, { partitionKey: "tenantId"; sortKey: "userId" }>(scope, "users", {
  schema: outputSchema<User>(UserSchema),
  key: { partitionKey: "tenantId", sortKey: "userId" } as const,
});

export const workersTable = new DistributedTable<Worker, { partitionKey: "tenantId"; sortKey: "workerId" }>(scope, "workers", {
  schema: outputSchema<Worker>(WorkerSchema),
  key: { partitionKey: "tenantId", sortKey: "workerId" } as const,
});

export const assignments = new DistributedTable<Assignment, { partitionKey: "tenantId"; sortKey: "assignmentId" }>(scope, "assignments", {
  schema: outputSchema<Assignment>(AssignmentSchema),
  key: { partitionKey: "tenantId", sortKey: "assignmentId" } as const,
});

export const approvals = new DistributedTable<Approval, { partitionKey: "tenantId"; sortKey: "approvalId" }>(scope, "approvals", {
  schema: outputSchema<Approval>(ApprovalSchema),
  key: { partitionKey: "tenantId", sortKey: "approvalId" } as const,
});

export const gatePasses = new DistributedTable<GatePass, { partitionKey: "tenantId"; sortKey: "passId" }>(scope, "gate-passes", {
  schema: outputSchema<GatePass>(GatePassSchema),
  key: { partitionKey: "tenantId", sortKey: "passId" } as const,
});

export const evidence = new DistributedTable<Evidence, { partitionKey: "tenantId"; sortKey: "evidenceId" }>(scope, "evidence", {
  schema: outputSchema<Evidence>(EvidenceSchema),
  key: { partitionKey: "tenantId", sortKey: "evidenceId" } as const,
});

export const auditEvents = new DistributedTable<AuditEvent, { partitionKey: "tenantId"; sortKey: "eventId" }>(scope, "audit-events", {
  schema: outputSchema<AuditEvent>(AuditEventSchema),
  key: { partitionKey: "tenantId", sortKey: "eventId" } as const,
});


export const identities = new DistributedTable<IdentityBinding, { partitionKey: "authUserId" }>(scope, "identities", {
  schema: outputSchema<IdentityBinding>(IdentityBindingSchema),
  key: { partitionKey: "authUserId" } as const,
});

export const notificationsTable = new DistributedTable<Notification, { partitionKey: "tenantId"; sortKey: "notificationId" }>(scope, "notifications", {
  schema: outputSchema<Notification>(NotificationSchema),
  key: { partitionKey: "tenantId", sortKey: "notificationId" } as const,
});

export const digestsTable = new DistributedTable<Digest, { partitionKey: "tenantId"; sortKey: "digestId" }>(scope, "digests", {
  schema: outputSchema<Digest>(DigestSchema),
  key: { partitionKey: "tenantId", sortKey: "digestId" } as const,
});

export const agentTurnsTable = new DistributedTable<AgentTurn, { partitionKey: "tenantId"; sortKey: "turnId" }>(scope, "agent-turns", {
  schema: outputSchema<AgentTurn>(AgentTurnSchema),
  key: { partitionKey: "tenantId", sortKey: "turnId" } as const,
});

// ---------------------------------------------------------------------------
// Evidence storage — FileBucket (S3 on AWS, local filesystem mock in dev)
//
// Storage key convention: evidence/<tenantId>/<communityId>/<requestId>/<evidenceId>
// Operations expose pre-signed upload/download URLs; the bucket itself is never
// publicly accessible. Upload URLs expire in 15 minutes; download URLs in 1 hour.
//
// CORS allows PUT from any origin so the browser can upload directly to S3
// without proxying through Lambda.
// ---------------------------------------------------------------------------

export const evidenceBucket = new FileBucket(scope, "evidence", {
  corsRules: [
    {
      allowedOrigins: ["*"],
      allowedMethods: ["PUT", "GET"],
      allowedHeaders: ["Content-Type", "Content-Length"],
      maxAge: 3600,
    },
  ],
  lifecycleRules: [
    // Expire temporary voice transcription files after 30 days (Task 4).
    { prefix: "voice/", expirationDays: 30 },
  ],
  removalPolicy: "retain",
});
