/**
 * Digest service — aggregate recurring issues and generate weekly digest.
 *
 * Rules:
 * - Only authorized roles may generate digests.
 * - Sensitive submissions (COMPLAINT type) are omitted from general view
 *   unless the caller has ASSOCIATION_REVIEWER or higher privilege.
 * - Counts are presented as factual numbers, not community consensus.
 */

import { v4 as uuidv4 } from "uuid";
import {
  type MaintenanceRequest,
  type Digest,
  type RecurringIssue,
  type Role,
  type ServiceCategory,
} from "../domain/schemas.js";
import { requireRole, canGenerateDigest } from "../domain/authorization.js";

export class DigestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DigestError";
  }
}

/** Group requests by category+location theme and identify recurrence */
export function identifyRecurringIssues(params: {
  requests: MaintenanceRequest[];
  communityId: string;
  periodStart: Date;
  periodEnd: Date;
}): RecurringIssue[] {
  const { requests, communityId, periodStart, periodEnd } = params;

  // Only count MAINTENANCE requests in the period window
  const inPeriod = requests.filter((r) => {
    if (r.submittedForCommunityId !== communityId) return false;
    if (r.type !== "MAINTENANCE") return false;
    const created = new Date(r.createdAt);
    return created >= periodStart && created <= periodEnd;
  });

  // Group by category + derived location key
  const groups = new Map<
    string,
    { category: ServiceCategory; area: string; reqs: MaintenanceRequest[] }
  >();

  for (const req of inPeriod) {
    if (!req.category) continue;
    const area = req.location.tower
      ? `Tower ${req.location.tower}`
      : req.location.description ?? "Common Area";
    const key = `${req.category}::${area}`;
    if (!groups.has(key)) {
      groups.set(key, { category: req.category, area, reqs: [] });
    }
    groups.get(key)!.reqs.push(req);
  }

  const issues: RecurringIssue[] = [];
  for (const [, group] of groups) {
    if (group.reqs.length < 2) continue; // only flag if 2+ reports

    const sorted = group.reqs.slice().sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    const resolved = group.reqs.filter((r) => r.status === "RESOLVED").length;

    issues.push({
      tenantId: group.reqs[0].tenantId,
      issueId: uuidv4(),
      communityId,
      category: group.category,
      theme: `${group.category.charAt(0) + group.category.slice(1).toLowerCase()} — ${group.area}`,
      affectedAreas: [group.area],
      requestIds: group.reqs.map((r) => r.requestId),
      count: group.reqs.length,
      firstSeenAt: sorted[0].createdAt,
      lastSeenAt: sorted[sorted.length - 1].createdAt,
      recommendedAction:
        resolved < group.reqs.length
          ? `${group.reqs.length - resolved} unresolved ${group.category.toLowerCase()} issue(s) in ${group.area} — schedule inspection`
          : undefined,
      resolvedCount: resolved,
    });
  }

  return issues.sort((a, b) => b.count - a.count);
}

export function buildDigest(params: {
  tenantId: string;
  communityId: string;
  actorUserId: string;
  actorRole: Role;
  requests: MaintenanceRequest[];
  periodStart: Date;
  periodEnd: Date;
  now: Date;
}): Digest {
  const { tenantId, communityId, actorUserId, actorRole, requests, periodStart, periodEnd, now } =
    params;
  requireRole(actorRole, canGenerateDigest, "generate a community digest");

  // Exclude COMPLAINT/SUGGESTION unless reviewer
  const canSeeSensitive = ["ASSOCIATION_REVIEWER", "PLATFORM_ADMIN"].includes(actorRole);
  const visible = requests.filter((r) => {
    if (!canSeeSensitive && (r.type === "COMPLAINT" || r.type === "SUGGESTION")) return false;
    return true;
  });

  const communityRequests = visible.filter(
    (r) => r.submittedForCommunityId === communityId,
  );

  const inPeriod = communityRequests.filter((r) => {
    const created = new Date(r.createdAt);
    return created >= periodStart && created <= periodEnd;
  });

  const resolved = inPeriod.filter((r) => r.status === "RESOLVED").length;
  const escalated = inPeriod.filter((r) => r.status === "ESCALATED").length;
  const open = inPeriod.filter(
    (r) => !["RESOLVED", "EXPIRED", "CANCELLED", "REJECTED", "ESCALATED"].includes(r.status),
  ).length;

  const recurringIssues = identifyRecurringIssues({
    requests: inPeriod,
    communityId,
    periodStart,
    periodEnd,
  });

  const themes = [...new Set(recurringIssues.map((i) => i.theme))];

  return {
    tenantId,
    digestId: uuidv4(),
    communityId,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    totalRequests: inPeriod.length,
    resolvedRequests: resolved,
    escalatedRequests: escalated,
    openRequests: open,
    recurringIssues,
    themes,
    generatedAt: now.toISOString(),
    generatedByUserId: actorUserId,
  };
}
