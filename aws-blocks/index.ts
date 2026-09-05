import { ApiNamespace } from "@aws-blocks/blocks";
import { scope, authApi as authenticationApi } from "../src/adapters/blocks/resources.js";
import { createOperations } from "../src/application/operations.js";
export const authApi = authenticationApi;
export const api = new ApiNamespace(scope, "api", createOperations);
