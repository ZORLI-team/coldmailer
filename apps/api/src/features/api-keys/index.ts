/**
 * Public API keys (F-048, T-061): workspace keys scoped to one role, shown
 * once and stored hashed, and their sign-in around the route registry's
 * session guards.
 */
export { API_KEY_ERRORS } from "./errors.ts";
export {
  apiKeyOf,
  verifyKey,
  withApiKeys,
  withApiKeysCaller,
  withApiKeysRecentSignIn,
} from "./auth.ts";
export { apiKeyRoutes } from "./http/index.ts";
export { roleMaps, setRoleSource, type RoleMaps, type RoleSource } from "./roles.ts";
export { KEY_PREFIX, parseKey } from "./token.ts";
