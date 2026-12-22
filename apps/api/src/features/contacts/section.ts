/**
 * The workspace's `contact_finding` settings section (AC-F039-3; D-024):
 *
 * - `acceptRisky`: risky addresses may be enrolled too (off: only valid ones);
 * - `allowFreeMail`: addresses at free mail services (gmail.com and the
 *   like) may be enrolled (off by default).
 *
 * Changed through the settings API (`PUT /v1/settings/contact_finding`,
 * `settings.update`); registered in `src/http/routes/index.ts`.
 */
import { z } from "zod";
import { defineSettingsSection } from "../../platform/settings/index.ts";

export const contactFindingSection = defineSettingsSection({
  key: "contact_finding",
  scope: "workspace",
  description:
    "Which found addresses may be enrolled: risky ones, and those at free mail services.",
  // A looser object than other sections use. Values saved before CR-147 also list finders and
  // verifiers. Those are dropped here, since refusing the value would silently reset both choices.
  schema: z.object({ acceptRisky: z.boolean(), allowFreeMail: z.boolean() }),
  defaults: { acceptRisky: false, allowFreeMail: false },
});
export type ContactFindingSettings = z.infer<typeof contactFindingSection.schema>;
