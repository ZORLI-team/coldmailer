/**
 * First-run setup (F-009): the setup state, the setup code and SETUP_TOKEN
 * (D-024), the saved app origins, the BuildBase
 * credential test and storage, the first-admin claim for sign-in (T-014), the
 * gate's question and the runtime config source. The routes and the gate
 * middleware are in `src/http/routes/setup/`.
 */
export {
  buildBaseChangesSchema,
  buildBaseCredentialsSchema,
  publicPart,
  testBuildBaseCredentials,
  type BuildBaseChanges,
  type BuildBaseCredentials,
  type BuildBaseCredentialTest,
  type CredentialTestOptions,
} from "./credentials.ts";
export {
  APP_ORIGINS_SECTION_KEY,
  appOriginsSection,
  appOriginsStateSchema,
  type AppOriginsState,
} from "./app-origins.ts";
export { SETUP_ERRORS } from "./errors.ts";
export {
  BUILDBASE_API_TOKEN,
  BUILDBASE_CLIENT_SECRET,
  createSetup,
  SETUP_TOKEN_ACTOR,
  type Setup,
  type PublicSetupStatus,
  type SetupAccessKind,
  type SetupActor,
  type SetupOptions,
  type SetupStatus,
} from "./service.ts";
export {
  buildBasePublicSchema,
  isSetUp,
  SETUP_SECTION_KEY,
  setupSection,
  setupSections,
  setupStateSchema,
  type BuildBasePublic,
  type SetupState,
} from "./state.ts";
export {
  createSetupCodeStore,
  newSetupCode,
  normaliseSetupCode,
  SETUP_CODE_BITS,
  SETUP_CODE_SECTION_KEY,
  setupCodeHash,
  setupCodeSection,
  setupCodeStateSchema,
  type SetupCodeState,
  type SetupCodeStore,
} from "./setup-code.ts";
export { savedSecret, storeSecret } from "./secrets.ts";
export { createSetupStore, type SetupStore, type StoredSetup } from "./store.ts";
export {
  checkSetupToken,
  hasSetupToken,
  sameToken,
  setupSecretsOf,
  tokenRetired,
  type SetupSecrets,
} from "./token.ts";
export { isInstanceSetUp, setupConfigSource, setupOf, type SetupOverrides } from "./worker.ts";
