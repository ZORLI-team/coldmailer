/** The API's HTTP layer: the app, the route registry and the middleware. */
export { createApp, type CreateAppOptions } from "./app.ts";
export { HTTP_ERRORS } from "./errors.ts";
export { CORRELATION_HEADER } from "./middleware/correlation.ts";
export { buildOpenApiDocument, OPENAPI_INFO, type OpenApiDocument } from "./openapi/document.ts";
export {
  defineRoute,
  isPermission,
  newApi,
  PUBLIC,
  register,
  setPermissionGuard,
  type ApiRoute,
  type Permission,
  type PermissionGuard,
} from "./registry.ts";
export type { Api, AppEnv, AppVariables } from "./types.ts";
