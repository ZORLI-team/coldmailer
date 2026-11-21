/**
 * The ZeroBounce verifier adapter (F-039, AC-F039-2; D-013): optional, off
 * until a workspace saves its own ZeroBounce key and turns ZeroBounce on.
 * Registered in `src/registry.ts`.
 */
export { createZeroBounceAdapter, verdictOf } from "./adapter.ts";
export {
  ZEROBOUNCE_API_KEY_SECRET,
  ZEROBOUNCE_VALIDATE_URL,
  zeroBounceConfigSchema,
  zeroBounceManifest,
  type ZeroBounceConfig,
} from "./manifest.ts";
