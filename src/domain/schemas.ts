import { z } from "zod";

export const IdSchema = z.string().min(1);
export const TimestampSchema = z.string().datetime({ offset: true });
export const IdempotencyKeySchema = z.string().min(1).max(128);

export const RoleSchema = z.enum([
  "RESIDENT",
  "TRUSTED_DELEGATE",
  "WORKER",
  "SECURITY_GUARD",
  "AMC_MANAGER",
  "ASSOCIATION_REVIEWER",
  "PLATFORM_ADMIN",
]);
export type Role = z.infer<typeof RoleSchema>;

export const ServiceCategorySchema = z.enum([
  "PLUMBING",
  "HOUSEKEEPING",
  "ELECTRICAL",
  "COMMON_AREA_INCIDENT",
]);
export type ServiceCategory = z.infer<typeof ServiceCategorySchema>;

export const ProviderStatusSchema = z.enum([
  "PENDING_VERIFICATION",
  "APPROVED",
  "TEMPORARILY_UNAVAILABLE",
  "INACTIVE",
  "REJECTED",
]);
export type ProviderStatus = z.infer<typeof ProviderStatusSchema>;

export const ProviderSourceSchema = z.enum(["AMC_ROSTER", "COMMUNITY_CONTRIBUTED"]);
export type ProviderSource = z.infer<typeof ProviderSourceSchema>;

export const RequestStatusSchema = z.enum([
  "SUBMITTED",
  "NEEDS_INFO",
  "VALIDATED",
  "OFFERED",
  "ASSIGNED",
  "IN_PROGRESS",
  "APPROVAL_PENDING",
  "EVIDENCE_SUBMITTED",
  "RESOLVED",
  "REOPENED",
  "UNFULFILLED",
  "ESCALATED",
  "EXPIRED",
  "CANCELLED",
  "REJECTED",
]);
export type RequestStatus = z.infer<typeof RequestStatusSchema>;

export const RequestTypeSchema = z.enum([
  "MAINTENANCE",
  "COMPLAINT",
  "SUGGESTION",
  "GATE_PASS",
  "AMENITY",
]);
export type RequestType = z.infer<typeof RequestTypeSchema>;

export const CommunitySchema = z.object({
  tenantId: IdSchema,
  communityId: IdSchema,
  name: z.string().min(1).max(200),
  address: z.string().min(1).max(500),
  city: z.string().min(1).max(100),
  amcId: IdSchema.optional(),
  createdAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type Community = z.infer<typeof CommunitySchema>;

export const UserSchema = z.object({
  tenantId: IdSchema,
  userId: IdSchema,
  username: IdSchema,
  displayName: z.string().min(1).max(200),
  role: RoleSchema,
  communityId: IdSchema.optional(),
  language: z.enum(["en", "kn", "hi"]).default("en"),
  phone: z.string().max(20).optional(),
  active: z.boolean().default(true),
  createdAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type User = z.infer<typeof UserSchema>;

export const TrustedDelegateSchema = z.object({
  tenantId: IdSchema,
  delegateId: IdSchema,
  residentUserId: IdSchema,
  delegateUserId: IdSchema,
  permissions: z.array(z.enum(["CREATE_REQUEST", "CREATE_GATE_PASS"])),
  expiresAt: TimestampSchema,
  revokedAt: TimestampSchema.optional(),
  createdAt: TimestampSchema,
});
export type TrustedDelegate = z.infer<typeof TrustedDelegateSchema>;

export const WorkerSchema = z.object({
  tenantId: IdSchema,
  workerId: IdSchema,
  userId: IdSchema,
  skills: z.array(ServiceCategorySchema).min(1),
  authorizedCommunityIds: z.array(IdSchema).min(1),
  languages: z.array(z.enum(["en", "kn", "hi"])).min(1),
  active: z.boolean().default(true),
  currentLoad: z.number().int().nonnegative().default(0),
  createdAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type Worker = z.infer<typeof WorkerSchema>;

export const ServiceProviderSchema = z.object({
  tenantId: IdSchema,
  providerId: IdSchema,
  name: z.string().min(1).max(200),
  phone: z.string().min(5).max(20),
  whatsappNumber: z.string().max(20).optional(),
  serviceCategories: z.array(ServiceCategorySchema).min(1),
  languages: z.array(z.enum(["en", "kn", "hi"])).min(1),
  serviceArea: z.string().min(1).max(200),
  authorizedCommunityIds: z.array(IdSchema).min(1),
  source: ProviderSourceSchema,
  contributedByUserId: IdSchema.optional(),
  contributedAt: TimestampSchema.optional(),
  status: ProviderStatusSchema,
  verifiedByUserId: IdSchema.optional(),
  verifiedAt: TimestampSchema.optional(),
  rejectionReason: z.string().max(500).optional(),
  whatsappConsent: z.boolean().default(false),
  consentRecordedAt: TimestampSchema.optional(),
  completedJobCount: z.number().int().nonnegative().default(0),
  temporarilyUnavailableUntil: TimestampSchema.optional(),
  createdAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type ServiceProvider = z.infer<typeof ServiceProviderSchema>;

export const RequestLocationSchema = z.object({
  communityId: IdSchema,
  tower: z.string().max(20).optional(),
  floor: z.number().int().optional(),
  unit: z.string().max(20).optional(),
  description: z.string().max(200).optional(),
});
export type RequestLocation = z.infer<typeof RequestLocationSchema>;

export const MaintenanceRequestSchema = z.object({
  tenantId: IdSchema,
  requestId: IdSchema,
  type: RequestTypeSchema,
  category: ServiceCategorySchema.optional(),
  status: RequestStatusSchema,
  submittedByUserId: IdSchema,
  submittedForCommunityId: IdSchema,
  location: RequestLocationSchema,
  originalMessage: z.string().max(2000),
  originalLanguage: z.enum(["en", "kn", "hi"]),
  workingDescription: z.string().max(1000).optional(),
  urgency: z.enum(["NORMAL", "URGENT", "EMERGENCY"]).default("NORMAL"),
  expectedOutcome: z.string().max(500).optional(),
  missingFields: z.array(z.string()).default([]),
  preferredProviderId: IdSchema.optional(),
  assignedWorkerId: IdSchema.optional(),
  assignedProviderId: IdSchema.optional(),
  requiresHumanReview: z.boolean().default(false),
  reviewReason: z.string().max(500).optional(),
  offerCount: z.number().int().nonnegative().default(0),
  lastOfferedAt: TimestampSchema.optional(),
  acceptedAt: TimestampSchema.optional(),
  startedAt: TimestampSchema.optional(),
  completedAt: TimestampSchema.optional(),
  resolvedAt: TimestampSchema.optional(),
  expiresAt: TimestampSchema.optional(),
  closedAt: TimestampSchema.optional(),
  closureReason: z.string().max(500).optional(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type MaintenanceRequest = z.infer<typeof MaintenanceRequestSchema>;

export const AssignmentStatusSchema = z.enum([
  "OFFERED",
  "ACCEPTED",
  "REJECTED",
  "TIMED_OUT",
  "CANCELLED",
]);
export type AssignmentStatus = z.infer<typeof AssignmentStatusSchema>;

export const AssignmentSchema = z.object({
  tenantId: IdSchema,
  assignmentId: IdSchema,
  requestId: IdSchema,
  workerId: IdSchema.optional(),
  providerId: IdSchema.optional(),
  status: AssignmentStatusSchema,
  offeredAt: TimestampSchema,
  respondedAt: TimestampSchema.optional(),
  timeoutAt: TimestampSchema,
  idempotencyKey: IdempotencyKeySchema,
  version: z.number().int().nonnegative(),
});
export type Assignment = z.infer<typeof AssignmentSchema>;

export const ApprovalStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const ApprovalSchema = z.object({
  tenantId: IdSchema,
  approvalId: IdSchema,
  requestId: IdSchema,
  requestVersion: z.number().int().nonnegative(),
  reason: z.string().min(1).max(1000),
  amountInRupees: z.number().nonnegative().optional(),
  authorizedApproverRole: RoleSchema,
  status: ApprovalStatusSchema,
  approverUserId: IdSchema.optional(),
  decidedAt: TimestampSchema.optional(),
  approverNotes: z.string().max(500).optional(),
  idempotencyKey: IdempotencyKeySchema,
  createdAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const GatePassTypeSchema = z.enum(["VISITOR", "DELIVERY", "CAB", "SERVICE_PROVIDER"]);
export type GatePassType = z.infer<typeof GatePassTypeSchema>;

export const GatePassSchema = z.object({
  tenantId: IdSchema,
  passId: IdSchema,
  communityId: IdSchema,
  issuedByUserId: IdSchema,
  requestId: IdSchema.optional(),
  type: GatePassTypeSchema,
  visitorName: z.string().max(200).optional(),
  visitorPhone: z.string().max(20).optional(),
  vehicleNumber: z.string().max(30).optional(),
  purposeDescription: z.string().max(300).optional(),
  unitBeingVisited: z.string().max(20),
  validFrom: TimestampSchema,
  validUntil: TimestampSchema,
  singleEntry: z.boolean().default(true),
  revokedAt: TimestampSchema.optional(),
  revokedByUserId: IdSchema.optional(),
  entryRecordedAt: TimestampSchema.optional(),
  exitRecordedAt: TimestampSchema.optional(),
  guardUserId: IdSchema.optional(),
  idempotencyKey: IdempotencyKeySchema,
  createdAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type GatePass = z.infer<typeof GatePassSchema>;

export const EvidenceTypeSchema = z.enum(["PHOTO", "AUDIO", "DOCUMENT"]);

export const EvidenceSchema = z.object({
  tenantId: IdSchema,
  evidenceId: IdSchema,
  requestId: IdSchema,
  uploadedByUserId: IdSchema,
  type: EvidenceTypeSchema,
  storageKey: z.string().min(1).max(500),
  contentType: z.string().max(100),
  fileSizeBytes: z.number().int().positive(),
  checksum: z.string().max(64).optional(),
  description: z.string().max(300).optional(),
  uploadedAt: TimestampSchema,
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const AuditEventTypeSchema = z.enum([
  "REQUEST_CREATED",
  "REQUEST_STATUS_CHANGED",
  "ASSIGNMENT_OFFERED",
  "ASSIGNMENT_ACCEPTED",
  "ASSIGNMENT_REJECTED",
  "ASSIGNMENT_TIMED_OUT",
  "PROVIDER_CONTRIBUTED",
  "PROVIDER_VERIFIED",
  "PROVIDER_REJECTED",
  "PROVIDER_STATUS_CHANGED",
  "PROVIDER_CONSENT_RECORDED",
  "APPROVAL_REQUESTED",
  "APPROVAL_DECIDED",
  "GATE_PASS_CREATED",
  "GATE_PASS_REVOKED",
  "GATE_PASS_ENTRY_RECORDED",
  "EVIDENCE_UPLOADED",
  "RESIDENT_CONFIRMED",
  "RESIDENT_DISPUTED",
  "ESCALATION_CREATED",
  "POLICY_CONSULTED",
]);
export type AuditEventType = z.infer<typeof AuditEventTypeSchema>;

export const AuditEventSchema = z.object({
  tenantId: IdSchema,
  eventId: IdSchema,
  eventType: AuditEventTypeSchema,
  actorUserId: IdSchema,
  actorRole: RoleSchema,
  subjectType: z.enum(["REQUEST", "PROVIDER", "GATE_PASS", "APPROVAL", "ASSIGNMENT"]),
  subjectId: IdSchema,
  communityId: IdSchema,
  payload: z.record(z.string(), z.unknown()).default({}),
  occurredAt: TimestampSchema,
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const CreateRequestCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  type: RequestTypeSchema,
  category: ServiceCategorySchema.optional(),
  location: RequestLocationSchema,
  originalMessage: z.string().min(1).max(2000),
  originalLanguage: z.enum(["en", "kn", "hi"]),
  urgency: z.enum(["NORMAL", "URGENT", "EMERGENCY"]).default("NORMAL"),
  preferredProviderId: IdSchema.optional(),
});
export type CreateRequestCommand = z.infer<typeof CreateRequestCommandSchema>;

export const ContributeProviderCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  name: z.string().min(1).max(200),
  phone: z.string().min(5).max(20),
  whatsappNumber: z.string().max(20).optional(),
  serviceCategories: z.array(ServiceCategorySchema).min(1),
  languages: z.array(z.enum(["en", "kn", "hi"])).min(1),
  serviceArea: z.string().min(1).max(200),
  authorizedCommunityIds: z.array(IdSchema).min(1),
});
export type ContributeProviderCommand = z.infer<typeof ContributeProviderCommandSchema>;

export const ReviewProviderCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  providerId: IdSchema,
  decision: z.enum(["APPROVE", "REJECT"]),
  rejectionReason: z.string().max(500).optional(),
  whatsappConsent: z.boolean().optional(),
});
export type ReviewProviderCommand = z.infer<typeof ReviewProviderCommandSchema>;

// Written only by the local operator provisioning command, never by public signup.
export const IdentityBindingSchema = z.object({
  authUserId: IdSchema,
  tenantId: IdSchema,
  userId: IdSchema,
});
export type IdentityBinding = z.infer<typeof IdentityBindingSchema>;

// ---------------------------------------------------------------------------
// Commands — Task 2 additions
// ---------------------------------------------------------------------------

export const AssignWorkerCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  workerId: IdSchema,
  note: z.string().max(500).optional(),
});
export type AssignWorkerCommand = z.infer<typeof AssignWorkerCommandSchema>;

export const AssignProviderCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  providerId: IdSchema,
  note: z.string().max(500).optional(),
});
export type AssignProviderCommand = z.infer<typeof AssignProviderCommandSchema>;

export const RespondToAssignmentCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  assignmentId: IdSchema,
  response: z.enum(["ACCEPT", "REJECT"]),
  rejectionReason: z.string().max(500).optional(),
});
export type RespondToAssignmentCommand = z.infer<typeof RespondToAssignmentCommandSchema>;

export const UpdateProgressCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  note: z.string().min(1).max(1000),
});
export type UpdateProgressCommand = z.infer<typeof UpdateProgressCommandSchema>;

export const SubmitEvidenceCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  type: EvidenceTypeSchema,
  storageKey: z.string().min(1).max(500),
  contentType: z.string().max(100),
  fileSizeBytes: z.number().int().positive().max(52_428_800), // 50 MB
  description: z.string().max(300).optional(),
  checksum: z.string().max(64).optional(),
});
export type SubmitEvidenceCommand = z.infer<typeof SubmitEvidenceCommandSchema>;

export const ConfirmResolutionCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  feedback: z.string().max(500).optional(),
});
export type ConfirmResolutionCommand = z.infer<typeof ConfirmResolutionCommandSchema>;

export const DisputeResolutionCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  reason: z.string().min(1).max(1000),
});
export type DisputeResolutionCommand = z.infer<typeof DisputeResolutionCommandSchema>;

export const RequestApprovalCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  reason: z.string().min(1).max(1000),
  amountInRupees: z.number().nonnegative().optional(),
});
export type RequestApprovalCommand = z.infer<typeof RequestApprovalCommandSchema>;

export const DecideApprovalCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  approvalId: IdSchema,
  decision: z.enum(["APPROVE", "REJECT"]),
  notes: z.string().max(500).optional(),
});
export type DecideApprovalCommand = z.infer<typeof DecideApprovalCommandSchema>;

export const CreateGatePassCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  communityId: IdSchema,
  type: GatePassTypeSchema,
  visitorName: z.string().max(200).optional(),
  visitorPhone: z.string().max(20).optional(),
  vehicleNumber: z.string().max(30).optional(),
  purposeDescription: z.string().max(300).optional(),
  unitBeingVisited: z.string().min(1).max(20),
  validFrom: TimestampSchema,
  validUntil: TimestampSchema,
  singleEntry: z.boolean().default(true),
  requestId: IdSchema.optional(),
});
export type CreateGatePassCommand = z.infer<typeof CreateGatePassCommandSchema>;

export const RevokeGatePassCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  passId: IdSchema,
});
export type RevokeGatePassCommand = z.infer<typeof RevokeGatePassCommandSchema>;

export const RecordGateEntryCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  passId: IdSchema,
  action: z.enum(["ENTRY", "EXIT"]),
});
export type RecordGateEntryCommand = z.infer<typeof RecordGateEntryCommandSchema>;

export const EscalateRequestCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  reason: z.string().min(1).max(1000),
});
export type EscalateRequestCommand = z.infer<typeof EscalateRequestCommandSchema>;

export const CancelRequestCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  reason: z.string().min(1).max(500).optional(),
});
export type CancelRequestCommand = z.infer<typeof CancelRequestCommandSchema>;

export const ReassignCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  toWorkerId: IdSchema.optional(),
  toProviderId: IdSchema.optional(),
  reason: z.string().min(1).max(500),
});
export type ReassignCommand = z.infer<typeof ReassignCommandSchema>;

export const ProvideInfoCommandSchema = z.object({
  idempotencyKey: IdempotencyKeySchema,
  requestId: IdSchema,
  updates: z.record(z.string(), z.string()),
  updatedMessage: z.string().min(1).max(2000).optional(),
});
export type ProvideInfoCommand = z.infer<typeof ProvideInfoCommandSchema>;

// ---------------------------------------------------------------------------
// Notification
// ---------------------------------------------------------------------------

export const NotificationChannelSchema = z.enum(["WHATSAPP", "IN_APP", "SMS"]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NotificationStatusSchema = z.enum(["PENDING", "SENT", "FAILED", "DEAD_LETTER"]);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const NotificationSchema = z.object({
  tenantId: IdSchema,
  notificationId: IdSchema,
  channel: NotificationChannelSchema,
  recipientUserId: IdSchema,
  recipientPhone: z.string().max(20).optional(),
  templateKey: z.string().min(1).max(100),
  language: z.enum(["en", "kn", "hi"]),
  payload: z.record(z.string(), z.string()),
  status: NotificationStatusSchema,
  attempts: z.number().int().nonnegative().default(0),
  lastAttemptAt: TimestampSchema.optional(),
  sentAt: TimestampSchema.optional(),
  errorMessage: z.string().max(500).optional(),
  createdAt: TimestampSchema,
});
export type Notification = z.infer<typeof NotificationSchema>;

// ---------------------------------------------------------------------------
// Digest / Recurring-issue aggregation
// ---------------------------------------------------------------------------

export const RecurringIssueSchema = z.object({
  tenantId: IdSchema,
  issueId: IdSchema,
  communityId: IdSchema,
  category: ServiceCategorySchema,
  theme: z.string().min(1).max(200),
  affectedAreas: z.array(z.string()).default([]),
  requestIds: z.array(IdSchema).default([]),
  count: z.number().int().positive(),
  firstSeenAt: TimestampSchema,
  lastSeenAt: TimestampSchema,
  recommendedAction: z.string().max(500).optional(),
  resolvedCount: z.number().int().nonnegative().default(0),
});
export type RecurringIssue = z.infer<typeof RecurringIssueSchema>;

export const DigestSchema = z.object({
  tenantId: IdSchema,
  digestId: IdSchema,
  communityId: IdSchema,
  periodStart: TimestampSchema,
  periodEnd: TimestampSchema,
  totalRequests: z.number().int().nonnegative(),
  resolvedRequests: z.number().int().nonnegative(),
  escalatedRequests: z.number().int().nonnegative(),
  openRequests: z.number().int().nonnegative(),
  recurringIssues: z.array(RecurringIssueSchema).default([]),
  themes: z.array(z.string()).default([]),
  generatedAt: TimestampSchema,
  generatedByUserId: IdSchema,
});
export type Digest = z.infer<typeof DigestSchema>;

// ---------------------------------------------------------------------------
// Agent turn — agentic coordination trace
// ---------------------------------------------------------------------------

export const AgentTurnSchema = z.object({
  tenantId: IdSchema,
  turnId: IdSchema,
  sessionId: IdSchema,
  requestId: IdSchema.optional(),
  actorUserId: IdSchema,
  inputText: z.string().max(2000),
  inputLanguage: z.enum(["en", "kn", "hi"]),
  translatedText: z.string().max(2000).optional(),
  detectedIntent: z.string().max(100).optional(),
  missingFields: z.array(z.string()).default([]),
  proposedCommand: z.string().max(100).optional(),
  proposedPayload: z.record(z.string(), z.unknown()).default({}),
  requiresHumanApproval: z.boolean().default(false),
  approvalReason: z.string().max(500).optional(),
  commandExecuted: z.boolean().default(false),
  commandResult: z.record(z.string(), z.unknown()).default({}),
  responseText: z.string().max(2000).optional(),
  responseLanguage: z.enum(["en", "kn", "hi"]),
  createdAt: TimestampSchema,
});
export type AgentTurn = z.infer<typeof AgentTurnSchema>;

// ---------------------------------------------------------------------------
// Job schedule (local background jobs)
// ---------------------------------------------------------------------------

export const ScheduledJobTypeSchema = z.enum([
  "REMINDER",
  "ASSIGNMENT_TIMEOUT",
  "REQUEST_EXPIRY",
  "DIGEST_GENERATION",
]);
export type ScheduledJobType = z.infer<typeof ScheduledJobTypeSchema>;

export const ScheduledJobSchema = z.object({
  tenantId: IdSchema,
  jobId: IdSchema,
  jobType: ScheduledJobTypeSchema,
  subjectId: IdSchema,
  scheduledAt: TimestampSchema,
  processedAt: TimestampSchema.optional(),
  cancelled: z.boolean().default(false),
  payload: z.record(z.string(), z.unknown()).default({}),
  createdAt: TimestampSchema,
});
export type ScheduledJob = z.infer<typeof ScheduledJobSchema>;
