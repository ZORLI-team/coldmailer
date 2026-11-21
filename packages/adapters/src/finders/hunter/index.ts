/**
 * The Hunter finder adapter (F-039, AC-F039-1; D-013): optional, off until a
 * workspace saves its own Hunter key and turns Hunter on. Registered in
 * `src/registry.ts`.
 */
export { createHunterAdapter, foundOf } from "./adapter.ts";
export {
  HUNTER_API_KEY_SECRET,
  HUNTER_FINDER_URL,
  hunterConfigSchema,
  hunterManifest,
  type HunterConfig,
} from "./manifest.ts";
