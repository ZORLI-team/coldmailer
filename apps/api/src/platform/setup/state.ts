/**
 * The instance's setup state (F-009), kept as an instance settings section so
 * every change is versioned, audited, cached in KV and announced with
 * setting.changed (F-010). The section lives in its own registry, not in
 * `settingsSections`, so the generic settings API can neither read nor change
 * it: only the setup routes and sign-in (T-014) do.
 *
 * - `buildbase`: BuildBase's public details, saved once they passed the
 *   credential test (AC-F009-2). The secrets are in the vault.
 * - `completedAt`: when BuildBase was first saved; until then every route
 *   except setup and health answers 503 (AC-F009-1).
 * - `instanceAdmins`: user ids; the first person to sign in after setup is
 *   added, and from then on the setup code (or SETUP_TOKEN) stops working
 *   (AC-F009-3). Since D-024 the claim also needs the setup code, so nobody
 *   who merely signs in first on a fresh deployment becomes its admin.
 */
import { z } from "zod";
import { createSettingsRegistry, defineSettingsSection } from "../settings/index.ts";
import { appOriginsSection } from "./app-origins.ts";
import { setupCodeSection } from "./setup-code.ts";

export const SETUP_SECTION_KEY = "setup";

/** The BuildBase details anyone may see (the app reads orgId and clientId from `/config.json`). */
export const buildBasePublicSchema = z.strictObject({
  /** The organisation's regional BuildBase API URL, without a trailing slash. */
  serverUrl: z.url(),
  /** The 24-hex organisation id from the BuildBase console. */
  orgId: z.string().regex(/^[0-9a-f]{24}$/),
  /** The auth client id of the hosted sign-in page. */
  clientId: z.string().min(1),
});
export type BuildBasePublic = z.infer<typeof buildBasePublicSchema>;

export const setupStateSchema = z.strictObject({
  buildbase: buildBasePublicSchema.nullable(),
  completedAt: z.number().int().nullable(),
  instanceAdmins: z.array(z.string().min(1)),
  /** When the first admin signed in and the setup code (or SETUP_TOKEN) stopped working. */
  tokenRetiredAt: z.number().int().nullable(),
});
export type SetupState = z.infer<typeof setupStateSchema>;

export const setupSection = defineSettingsSection({
  key: SETUP_SECTION_KEY,
  scope: "instance",
  description:
    "First-run setup: BuildBase's public details, when setup finished and the instance admins.",
  schema: setupStateSchema,
  defaults: { buildbase: null, completedAt: null, instanceAdmins: [], tokenRetiredAt: null },
});

/**
 * Setup's own registry, kept apart from the settings API: the setup state,
 * the setup code's hash and the saved app origins (D-024).
 */
export const setupSections = createSettingsRegistry()
  .define(setupSection)
  .define(setupCodeSection)
  .define(appOriginsSection);

export function isSetUp(state: SetupState): boolean {
  return state.completedAt !== null && state.buildbase !== null;
}
