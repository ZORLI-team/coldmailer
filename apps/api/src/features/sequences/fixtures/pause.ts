/**
 * "Pause all sending" for tests (CR-123, FLOW-3): the workspace's
 * `sending_pause` section saved straight to D1, as the settings API would,
 * with the `setting.changed` event its change carries.
 */
import type { Id } from "@ce/core/ids";
import { and, eq, settings } from "@ce/db";
import { db } from "../../mailboxes/fixtures/mailboxes-api.ts";

/** Pauses (or resumes) all sending in the workspace; answers the new version. */
export async function setSendingPaused(workspaceId: Id<"ws">, paused: boolean): Promise<number> {
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  const [current] = await workspace.select(settings, {
    where: eq(settings.section, "sending_pause"),
    limit: 1,
  });
  const version = (current?.version ?? 0) + 1;
  await database.batch([
    workspace.delete(settings, and(eq(settings.section, "sending_pause"))),
    workspace.insert(settings, {
      section: "sending_pause",
      version,
      value: { paused },
      updatedBy: null,
    }),
  ]);
  return version;
}
