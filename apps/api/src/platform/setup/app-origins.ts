/**
 * The app origins an instance admin saved in setup (decision D-024): the
 * exact origins allowed to call the API with credentials, in place of the
 * default derived from the API's own address. An empty list means "use the
 * default". The APP_ORIGINS variable, when set, overrides both.
 */
import { z } from "zod";
import { isWebOrigin } from "../../config/index.ts";
import { defineSettingsSection } from "../settings/index.ts";

export const APP_ORIGINS_SECTION_KEY = "app_origins";

export const appOriginsStateSchema = z.strictObject({
  origins: z.array(z.string().refine(isWebOrigin, "not an http(s) origin")),
});
export type AppOriginsState = z.infer<typeof appOriginsStateSchema>;

export const appOriginsSection = defineSettingsSection({
  key: APP_ORIGINS_SECTION_KEY,
  scope: "instance",
  description:
    "Origins the app is served from, allowed to call the API with credentials; empty uses the default derived from the API's address.",
  schema: appOriginsStateSchema,
  defaults: { origins: [] },
});
