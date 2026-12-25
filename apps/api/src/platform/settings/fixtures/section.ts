/** Saves settings for a test, as the Settings API would. */
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { createEventRuntime } from "../../../events/runtime.ts";
import { createSettings, type SectionValue, type SettingsCache } from "../index.ts";

const NO_CACHE: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** Saves a settings section's value for a workspace, or (null) the instance. */
export async function setSection(
  workspaceId: Id<"ws"> | null,
  section: string,
  value: SectionValue,
): Promise<void> {
  const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
  const settings = createSettings({ runtime: createEventRuntime(env), cache: NO_CACHE, logger });
  const scope = workspaceId === null ? settings.forInstance() : settings.forWorkspace(workspaceId);
  const { version } = await scope.read(section);
  await scope.update(section, { value, version }, { actor: "admin", correlationId: newId("cor") });
}
