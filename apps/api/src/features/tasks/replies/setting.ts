/**
 * What a workspace's agents do in place of the built-in AI (CR-185): the
 * `agent_work` settings section. Replies are read and answered by agents
 * when it says so and the task type is on; switching one type off gives
 * that step back to the built-in AI.
 */
import type { ReplyTaskKey } from "@ce/core/tasks";
import { and, eq, isNotNull, settings, taskTypes, type ScopedRepository } from "@ce/db";
import { z } from "zod";
import { defineSettingsSection } from "../../../platform/settings/index.ts";

export const agentWorkSection = defineSettingsSection({
  key: "agent_work",
  scope: "workspace",
  description:
    "What the workspace's own agents do as tasks in place of the built-in AI: reading replies and writing the answers.",
  schema: z.strictObject({ replies: z.boolean() }),
  defaults: { replies: false },
});

/** Whether agents do this kind of work on replies, read straight from D1. */
export async function agentsDo(repository: ScopedRepository, key: ReplyTaskKey): Promise<boolean> {
  const [row] = await repository.select(settings, {
    where: eq(settings.section, agentWorkSection.key),
    limit: 1,
  });
  const parsed = agentWorkSection.schema.safeParse(row?.value);
  if (!parsed.success || !parsed.data.replies) return false;
  const [off] = await repository.select(taskTypes, {
    where: and(eq(taskTypes.key, key), isNotNull(taskTypes.archivedAt)),
    limit: 1,
  });
  return off === undefined;
}
