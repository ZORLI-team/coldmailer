/**
 * The settings API (F-010): `GET/PUT /v1/settings/{section}` for the caller's
 * workspace, and `GET/PUT /v1/settings/{section}/instance` for the instance's
 * value. Registered in `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../registry.ts";
import { readInstanceSettingRoute, readSettingRoute } from "./read-setting.ts";
import { updateInstanceSettingRoute, updateSettingRoute } from "./update-setting.ts";

export { INSTANCE_SETTINGS_READ, SETTINGS_READ } from "./read-setting.ts";
export { INSTANCE_SETTINGS_UPDATE, SETTINGS_UPDATE } from "./update-setting.ts";

export const settingsRoutes: readonly ApiRoute[] = [
  readSettingRoute,
  updateSettingRoute,
  readInstanceSettingRoute,
  updateInstanceSettingRoute,
];
