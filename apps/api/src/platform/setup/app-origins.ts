/**
 * The app origins an instance admin saved in setup (decision D-024): the
 * exact origins allowed to call the API with credentials, in place of the
 * default derived from the API's own address. An empty list means "use the
 * default". The APP_ORIGINS variable, when set, overrides both.
 */
import { z } from "zod";
import { isWebOrigin } from "../../config/index.ts";
import { defineSettingsSection, type SettingChange } from "../settings/index.ts";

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

interface OriginSettings {
  read(key: typeof APP_ORIGINS_SECTION_KEY): Promise<{ version: number }>;
  value(section: typeof appOriginsSection): Promise<AppOriginsState>;
  update(
    key: typeof APP_ORIGINS_SECTION_KEY,
    next: { value: AppOriginsState; version: number },
    change: SettingChange,
  ): Promise<unknown>;
}

/**
 * Writes the saved origins. `pin` saves the first admin's own origin when
 * nothing was saved yet, so the derived default (every origin on the API's
 * domain) gives way to the one origin the app is known to be served from.
 */
export function appOriginsWriter(settings: OriginSettings, fresh: OriginSettings) {
  async function save(origins: readonly string[], change: SettingChange): Promise<void> {
    const current = await fresh.read(APP_ORIGINS_SECTION_KEY);
    const value = { origins: [...new Set(origins)] };
    await settings.update(APP_ORIGINS_SECTION_KEY, { value, version: current.version }, change);
  }
  async function pin(origin: string | undefined, change: SettingChange): Promise<void> {
    if (origin === undefined || !isWebOrigin(origin)) return;
    if ((await fresh.value(appOriginsSection)).origins.length > 0) return;
    await save([origin], change);
  }
  return { save, pin };
}
