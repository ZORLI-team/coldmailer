/** Request and answer schemas of `/v1/settings/{section}` (F-010). */
import { z } from "@hono/zod-openapi";
import { SECTION_KEY_PATTERN, settingRecordSchema } from "../../../platform/settings/index.ts";

/**
 * The sections a workspace has values of its own for, named in the API
 * document and so in the agent's tools, which cannot list them otherwise
 * (CR-165). `settings.test.ts` holds this list to the registry.
 */
export const WORKSPACE_SECTIONS = Object.freeze([
  "agent_work",
  "company_details",
  "compliance_footer",
  "contact_finding",
  "models",
  "private_mailboxes",
  "reply_voice",
  "send_window",
  "sending",
  "sending_domains",
  "sending_pause",
  "tracking",
] as const);

export const sectionParamsSchema = z.object({
  section: z
    .string()
    .regex(SECTION_KEY_PATTERN)
    .openapi({
      param: { name: "section", in: "path" },
      description: `The settings section. A workspace's sections: ${WORKSPACE_SECTIONS.map((name) => `\`${name}\``).join(", ")}.`,
      example: "send_window",
    }),
});

export const settingBodySchema = z
  .object({
    value: z
      .record(z.string(), z.unknown())
      .openapi({ description: "The whole section, checked against its schema." }),
    version: z.number().int().nonnegative().openapi({
      description: "The version you loaded (0 when nothing was stored). A newer one answers 409.",
    }),
  })
  .openapi("SettingChange");

export const settingAnswerSchema = z
  .object({ setting: settingRecordSchema })
  .openapi("SettingAnswer");
