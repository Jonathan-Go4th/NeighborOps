import type { Role, ProviderStatus } from "./schemas.js";

export class AuthorizationError extends Error {
  constructor(
    public readonly actorRole: Role,
    public readonly action: string,
    reason?: string,
  ) {
    super(`Role ${actorRole} is not authorized to ${action}${reason ? `: ${reason}` : ""}`);
    this.name = "AuthorizationError";
  }
}

export function canSubmitRequest(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "TRUSTED_DELEGATE" ||
    role === "AMC_MANAGER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canContributeProvider(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "AMC_MANAGER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canReviewProvider(role: Role): boolean {
  return (
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canChangeProviderStatus(role: Role): boolean {
  return (
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canDecideApproval(role: Role): boolean {
  return (
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canCreateGatePass(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "TRUSTED_DELEGATE" ||
    role === "AMC_MANAGER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canRevokeGatePass(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canRecordGateEntry(role: Role): boolean {
  return role === "SECURITY_GUARD" || role === "AMC_MANAGER" || role === "PLATFORM_ADMIN";
}

export function canRespondToAssignment(role: Role): boolean {
  return role === "WORKER" || role === "AMC_MANAGER" || role === "PLATFORM_ADMIN";
}

export function canEscalateRequest(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canCancelRequest(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canRejectRequest(role: Role): boolean {
  return role === "AMC_MANAGER" || role === "ASSOCIATION_REVIEWER" || role === "PLATFORM_ADMIN";
}

export function isProviderEligibleForRouting(provider: {
  status: ProviderStatus;
  whatsappConsent: boolean;
  temporarilyUnavailableUntil?: string;
}): boolean {
  if (provider.status !== "APPROVED") return false;
  if (!provider.whatsappConsent) return false;
  if (
    provider.temporarilyUnavailableUntil &&
    new Date(provider.temporarilyUnavailableUntil) > new Date()
  ) {
    return false;
  }
  return true;
}

export function canAssignWork(role: Role): boolean {
  return role === "AMC_MANAGER" || role === "PLATFORM_ADMIN";
}

export function canValidateRequest(role: Role): boolean {
  return role === "AMC_MANAGER" || role === "PLATFORM_ADMIN" || role === "ASSOCIATION_REVIEWER";
}

export function canSubmitEvidence(role: Role): boolean {
  return role === "WORKER" || role === "AMC_MANAGER" || role === "PLATFORM_ADMIN";
}

export function canConfirmResolution(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "TRUSTED_DELEGATE" ||
    role === "AMC_MANAGER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canRequestApproval(role: Role): boolean {
  return role === "WORKER" || role === "AMC_MANAGER" || role === "PLATFORM_ADMIN";
}

export function canGenerateDigest(role: Role): boolean {
  return (
    role === "AMC_MANAGER" ||
    role === "ASSOCIATION_REVIEWER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canViewWorkerInbox(role: Role): boolean {
  return role === "WORKER" || role === "AMC_MANAGER" || role === "PLATFORM_ADMIN";
}

export function canProvideInfo(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "TRUSTED_DELEGATE" ||
    role === "AMC_MANAGER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canUseAgentCoordinator(role: Role): boolean {
  return (
    role === "RESIDENT" ||
    role === "TRUSTED_DELEGATE" ||
    role === "WORKER" ||
    role === "AMC_MANAGER" ||
    role === "PLATFORM_ADMIN"
  );
}

export function requireRole(
  actorRole: Role,
  check: (role: Role) => boolean,
  action: string,
): void {
  if (!check(actorRole)) {
    throw new AuthorizationError(actorRole, action);
  }
}

export function requireSameTenant(
  sessionTenantId: string,
  recordTenantId: string,
  resourceDescription: string,
): void {
  if (sessionTenantId !== recordTenantId) {
    throw new AuthorizationError(
      "RESIDENT" as Role,
      `access ${resourceDescription}`,
      "cross-tenant access denied",
    );
  }
}
