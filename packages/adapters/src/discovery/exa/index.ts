/**
 * The Exa discovery adapter (F-036, AC-F036-3; D-013): optional, off until a
 * workspace saves its own Exa key and turns Exa on. Registered in
 * `src/registry.ts`.
 */
export { companiesOf, createExaAdapter } from "./adapter.ts";
export {
  EXA_API_KEY_SECRET,
  EXA_SEARCH_URL,
  exaConfigSchema,
  exaManifest,
  type ExaConfig,
} from "./manifest.ts";
