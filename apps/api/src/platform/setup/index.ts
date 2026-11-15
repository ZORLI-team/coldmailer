/**
 * First-run setup (F-009): the setup state, SETUP_TOKEN, the BuildBase
 * credential test and storage, the first-admin claim for sign-in (T-014), the
 * gate's question and the runtime config source. The routes and the gate
 * middleware are in `src/http/routes/setup/`.
 */
export {
  buildBaseCredentialsSchema,
  publicPart,
  testBuildBaseCredentials,
  type BuildBaseCredentials,
  type BuildBaseCredentialTest,
  type CredentialTestOptions,
} from "./credentials.ts";
export { SETUP_ERRORS } from "./errors.ts";
export {
  BUILDBASE_API_TOKEN,
  BUILDBASE_CLIENT_SECRET,
  createSetup,
  SETUP_TOKEN_ACTOR,
  type Setup,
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
export { createSetupStore, type SetupStore, type StoredSetup } from "./store.ts";
export {
  checkSetupToken,
  sameToken,
  setupSecretsOf,
  tokenRetired,
  type SetupSecrets,
} from "./token.ts";
export { isInstanceSetUp, setupConfigSource, setupOf, type SetupOverrides } from "./worker.ts";
