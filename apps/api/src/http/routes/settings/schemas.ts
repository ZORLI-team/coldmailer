/** Request and answer schemas of `/v1/settings/{section}` (F-010). */
import { z } from "@hono/zod-openapi";
import { SECTION_KEY_PATTERN, settingRecordSchema } from "../../../platform/settings/index.ts";

export const sectionParamsSchema = z.object({
  section: z
    .string()
    .regex(SECTION_KEY_PATTERN)
    .openapi({
      param: { name: "section", in: "path" },
      description: "The settings section, for example `provider_apps`.",
      example: "provider_apps",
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
