import type { BlocksContext } from "@aws-blocks/core";
import { CreateRequestCommandSchema, ContributeProviderCommandSchema, ReviewProviderCommandSchema, ServiceCategorySchema, IdSchema, type CreateRequestCommand, type ContributeProviderCommand, type ReviewProviderCommand, type MaintenanceRequest } from "../domain/schemas.js";
import { requests, providers, communities } from "../adapters/blocks/resources.js";
import { resolveUser, requireCommunity, canReadRequest } from "./identity.js";
import { buildNewRequest } from "./requests.js";
import { buildPendingProvider, applyProviderReview } from "./providers.js";
import { isProviderEligibleForRouting } from "../domain/authorization.js";

export function createOperations(context: BlocksContext) {
  return {
    async getMyProfile() {
      const user = await resolveUser(context);
      const available = [];
      for await (const community of communities.query({ where: { tenantId: { equals: user.tenantId } } })) {
        try { await requireCommunity(user, community.communityId); available.push({ communityId: community.communityId, name: community.name }); } catch { /* inaccessible */ }
      }
      return { displayName: user.displayName, role: user.role, communities: available };
    },
    async createRequest(input: CreateRequestCommand) {
      const user = await resolveUser(context);
      const command = CreateRequestCommandSchema.parse(input);
      await requireCommunity(user, command.location.communityId);
      const request = buildNewRequest({ tenantId: user.tenantId, actorUserId: user.userId, actorRole: user.role, communityId: command.location.communityId, command, now: new Date() });
      await requests.put(request, { ifNotExists: true });
      return { requestId: request.requestId, status: request.status };
    },
    async getRequest(requestId: string) {
      const user = await resolveUser(context);
      const request = await requests.get({ tenantId: user.tenantId, requestId: IdSchema.parse(requestId) });
      if (!request) throw new Error("Request not found");
      await requireCommunity(user, request.submittedForCommunityId);
      if (!await canReadRequest(user, request)) throw new Error("Request access denied");
      return request;
    },
    async listRequests(communityId: string) {
      const user = await resolveUser(context);
      await requireCommunity(user, IdSchema.parse(communityId));
      const result: MaintenanceRequest[] = [];
      for await (const request of requests.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (request.submittedForCommunityId === communityId && await canReadRequest(user, request)) result.push(request);
      }
      return result;
    },
    async contributeProvider(input: ContributeProviderCommand) {
      const user = await resolveUser(context);
      const command = ContributeProviderCommandSchema.parse(input);
      for (const communityId of command.authorizedCommunityIds) await requireCommunity(user, communityId);
      const provider = buildPendingProvider({ tenantId: user.tenantId, actorUserId: user.userId, actorRole: user.role, command, now: new Date() });
      await providers.put(provider, { ifNotExists: true });
      return { providerId: provider.providerId, status: provider.status };
    },
    async reviewProvider(input: ReviewProviderCommand) {
      const user = await resolveUser(context);
      const command = ReviewProviderCommandSchema.parse(input);
      const provider = await providers.get({ tenantId: user.tenantId, providerId: command.providerId });
      if (!provider) throw new Error("Provider not found");
      for (const communityId of provider.authorizedCommunityIds) await requireCommunity(user, communityId);
      const updated = applyProviderReview({ provider, actorUserId: user.userId, actorRole: user.role, command, now: new Date() });
      await providers.put(updated, { ifFieldEquals: { version: provider.version } });
      return { providerId: updated.providerId, status: updated.status };
    },
    async listEligibleProviders(communityId: string, category: string) {
      const user = await resolveUser(context);
      await requireCommunity(user, IdSchema.parse(communityId));
      const serviceCategory = ServiceCategorySchema.parse(category);
      if (!["RESIDENT", "AMC_MANAGER", "PLATFORM_ADMIN", "ASSOCIATION_REVIEWER"].includes(user.role)) throw new Error("Provider access denied");
      const result = [];
      for await (const provider of providers.query({ where: { tenantId: { equals: user.tenantId } } })) {
        if (isProviderEligibleForRouting(provider) && provider.authorizedCommunityIds.includes(communityId) && provider.serviceCategories.includes(serviceCategory)) result.push(provider);
      }
      return result;
    },
  };
}
