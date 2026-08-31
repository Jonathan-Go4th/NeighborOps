import { v4 as uuidv4 } from "uuid";
import {
  ContributeProviderCommandSchema,
  ReviewProviderCommandSchema,
  type ContributeProviderCommand,
  type ReviewProviderCommand,
  type ServiceProvider,
  type Role,
} from "../domain/schemas.js";
import {
  requireRole,
  canContributeProvider,
  canReviewProvider,
} from "../domain/authorization.js";

export class ProviderBusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderBusinessError";
  }
}

export function buildPendingProvider(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: Role;
  command: ContributeProviderCommand;
  now: Date;
}): ServiceProvider {
  const { tenantId, actorUserId, actorRole, command, now } = params;
  ContributeProviderCommandSchema.parse(command);
  requireRole(actorRole, canContributeProvider, "contribute a service provider");
  const ts = now.toISOString();
  return {
    tenantId,
    providerId: uuidv4(),
    name: command.name,
    phone: command.phone,
    whatsappNumber: command.whatsappNumber,
    serviceCategories: command.serviceCategories,
    languages: command.languages,
    serviceArea: command.serviceArea,
    authorizedCommunityIds: command.authorizedCommunityIds,
    source: "COMMUNITY_CONTRIBUTED",
    contributedByUserId: actorUserId,
    contributedAt: ts,
    status: "PENDING_VERIFICATION",
    whatsappConsent: false,
    completedJobCount: 0,
    createdAt: ts,
    version: 0,
  };
}

export function applyProviderReview(params: {
  provider: ServiceProvider;
  actorUserId: string;
  actorRole: Role;
  command: ReviewProviderCommand;
  now: Date;
}): ServiceProvider {
  const { provider, actorUserId, actorRole, command, now } = params;
  ReviewProviderCommandSchema.parse(command);
  requireRole(actorRole, canReviewProvider, "review a provider contribution");
  if (command.providerId !== provider.providerId) {
    throw new ProviderBusinessError(
      `Command providerId ${command.providerId} does not match provider ${provider.providerId}`,
    );
  }
  if (provider.status !== "PENDING_VERIFICATION") {
    throw new ProviderBusinessError(
      `Provider ${provider.providerId} is not in PENDING_VERIFICATION (current: ${provider.status})`,
    );
  }
  const ts = now.toISOString();
  if (command.decision === "APPROVE") {
    return {
      ...provider,
      status: "APPROVED",
      verifiedByUserId: actorUserId,
      verifiedAt: ts,
      whatsappConsent: command.whatsappConsent ?? false,
      consentRecordedAt: command.whatsappConsent ? ts : provider.consentRecordedAt,
      version: provider.version + 1,
    };
  } else {
    return {
      ...provider,
      status: "REJECTED",
      verifiedByUserId: actorUserId,
      verifiedAt: ts,
      rejectionReason: command.rejectionReason,
      version: provider.version + 1,
    };
  }
}

export function deactivateProvider(
  provider: ServiceProvider,
  actorRole: Role,
  reason: string,
  _now: Date,
): ServiceProvider {
  requireRole(actorRole, canReviewProvider, "deactivate a provider");
  if (provider.status === "INACTIVE" || provider.status === "REJECTED") {
    throw new ProviderBusinessError(
      `Provider ${provider.providerId} is already ${provider.status}`,
    );
  }
  return {
    ...provider,
    status: "INACTIVE",
    rejectionReason: reason,
    version: provider.version + 1,
  };
}
