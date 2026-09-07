/**
 * Provider routing — deterministic selection of eligible workers and providers.
 *
 * Non-negotiable rules:
 * 1. Providers may only come from the AMC roster or manual society contributions.
 * 2. A contributed provider must be APPROVED, active and have whatsapp consent.
 * 3. Never search phone books, scrape websites or invent providers.
 * 4. Prefer AMC_ROSTER providers first, then COMMUNITY_CONTRIBUTED.
 * 5. Among equal-priority providers, prefer lower current load / higher completedJobCount.
 * 6. Two workers/providers cannot claim the same work — use optimistic concurrency at persist time.
 */

import type {
  MaintenanceRequest,
  Worker,
  ServiceProvider,
  ServiceCategory,
} from "../domain/schemas.js";
import { isProviderEligibleForRouting } from "../domain/authorization.js";

export type RoutingCandidate =
  | { kind: "WORKER"; worker: Worker; score: number }
  | { kind: "PROVIDER"; provider: ServiceProvider; score: number };

/**
 * Find all workers eligible to handle a request, scored by suitability.
 * Lower currentLoad = higher score.
 */
export function findEligibleWorkers(params: {
  request: MaintenanceRequest;
  workers: Worker[];
}): Worker[] {
  const { request, workers } = params;
  const category = request.category as ServiceCategory;

  return workers
    .filter(
      (w) =>
        w.active &&
        w.skills.includes(category) &&
        w.authorizedCommunityIds.includes(request.submittedForCommunityId),
    )
    .sort((a, b) => a.currentLoad - b.currentLoad);
}

/**
 * Find all providers eligible to handle a request, scored by suitability.
 * AMC_ROSTER ranks above COMMUNITY_CONTRIBUTED; within same source, higher
 * completedJobCount wins.
 */
export function findEligibleProviders(params: {
  request: MaintenanceRequest;
  providers: ServiceProvider[];
  now: Date;
}): ServiceProvider[] {
  const { request, providers, now } = params;
  const category = request.category as ServiceCategory;

  const eligible = providers.filter(
    (p) =>
      isProviderEligibleForRouting({
        status: p.status,
        whatsappConsent: p.whatsappConsent,
        temporarilyUnavailableUntil: p.temporarilyUnavailableUntil,
      }) &&
      p.authorizedCommunityIds.includes(request.submittedForCommunityId) &&
      p.serviceCategories.includes(category) &&
      (!p.temporarilyUnavailableUntil ||
        new Date(p.temporarilyUnavailableUntil) <= now),
  );

  // Prefer preferred provider if specified and eligible
  if (request.preferredProviderId) {
    const preferred = eligible.find((p) => p.providerId === request.preferredProviderId);
    if (preferred) {
      return [preferred, ...eligible.filter((p) => p.providerId !== request.preferredProviderId)];
    }
  }

  return eligible.sort((a, b) => {
    // AMC_ROSTER first
    const sourceScore = (p: ServiceProvider) => (p.source === "AMC_ROSTER" ? 1 : 0);
    const diff = sourceScore(b) - sourceScore(a);
    if (diff !== 0) return diff;
    // Higher completed jobs second
    return b.completedJobCount - a.completedJobCount;
  });
}

/**
 * Rank all candidates (workers + providers) for a request.
 */
export function rankCandidates(params: {
  request: MaintenanceRequest;
  workers: Worker[];
  providers: ServiceProvider[];
  now: Date;
}): RoutingCandidate[] {
  const { request, workers, providers, now } = params;

  const workerCandidates: RoutingCandidate[] = findEligibleWorkers({ request, workers }).map(
    (w, i) => ({ kind: "WORKER", worker: w, score: 100 - i }),
  );

  const providerCandidates: RoutingCandidate[] = findEligibleProviders({
    request,
    providers,
    now,
  }).map((p, i) => ({ kind: "PROVIDER", provider: p, score: 80 - i }));

  // Workers first (on-staff, no consent overhead), then providers
  return [...workerCandidates, ...providerCandidates];
}

/**
 * Select a single best candidate for an initial offer.
 * Returns undefined when nobody is available.
 */
export function selectBestCandidate(params: {
  request: MaintenanceRequest;
  workers: Worker[];
  providers: ServiceProvider[];
  now: Date;
  excludeWorkerIds?: string[];
  excludeProviderIds?: string[];
}): RoutingCandidate | undefined {
  const { excludeWorkerIds = [], excludeProviderIds = [] } = params;

  const all = rankCandidates(params).filter((c) => {
    if (c.kind === "WORKER") return !excludeWorkerIds.includes(c.worker.workerId);
    return !excludeProviderIds.includes(c.provider.providerId);
  });

  return all[0];
}
