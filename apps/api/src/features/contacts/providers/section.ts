/**
 * The workspace's `contact_finding` settings section (AC-F039-2,
 * AC-F039-3; D-013, D-024):
 *
 * - `acceptRisky`: risky addresses may be enrolled too (off: only valid ones);
 * - `allowFreeMail`: addresses at free mail services (gmail.com and the
 *   like) may be enrolled (off by default);
 * - `finders` and `verifiers`: the outside providers it turned on. Each
 *   runs only when listed here and the workspace's own key for it is in
 *   the vault.
 *
 * Changed through the settings API (`PUT /v1/settings/contact_finding`,
 * `settings.update`); registered in `src/http/routes/index.ts`.
 */
import { z } from "zod";
import { defineSettingsSection } from "../../../platform/settings/index.ts";

/** The finders and verifiers this server can run (adapters of the `finder` and `verifier` kinds). */
export const FINDER_PROVIDERS = ["hunter"] as const;
export const VERIFIER_PROVIDERS = ["zerobounce"] as const;
export type FinderProvider = (typeof FINDER_PROVIDERS)[number];
export type VerifierProvider = (typeof VERIFIER_PROVIDERS)[number];
export type ContactProvider = FinderProvider | VerifierProvider;
export const CONTACT_PROVIDERS: readonly ContactProvider[] = Object.freeze([
  ...FINDER_PROVIDERS,
  ...VERIFIER_PROVIDERS,
]);

export const contactFindingSection = defineSettingsSection({
  key: "contact_finding",
  scope: "workspace",
  description:
    "Which addresses may be enrolled (risky ones, free mail) and the outside finders and verifiers the workspace turned on, each run with its own key.",
  schema: z.strictObject({
    acceptRisky: z.boolean(),
    allowFreeMail: z.boolean(),
    finders: z.array(z.enum(FINDER_PROVIDERS)),
    verifiers: z.array(z.enum(VERIFIER_PROVIDERS)),
  }),
  defaults: { acceptRisky: false, allowFreeMail: false, finders: [], verifiers: [] },
});
export type ContactFindingSettings = z.infer<typeof contactFindingSection.schema>;
