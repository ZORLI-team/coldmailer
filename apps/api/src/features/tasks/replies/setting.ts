/**
 * What a workspace's agents do in place of the built-in AI (CR-185): the
 * `agent_work` settings section. Replies are read and answered by agents
 * when it says so and the task type is on; switching one type off gives
 * that step back to the built-in AI.
 */
import { TASK_HOLDING_REPLY_MAX_CHARACTERS } from "@ce/core/constants";
import type { ReplyTaskKey } from "@ce/core/tasks";
import { and, eq, isNotNull, settings, taskTypes, type ScopedRepository } from "@ce/db";
import { z } from "zod";
import { defineSettingsSection } from "../../../platform/settings/index.ts";

export const agentWorkSection = defineSettingsSection({
  key: "agent_work",
  scope: "workspace",
  description:
    "What the workspace's own agents do as tasks in place of the built-in AI: reading replies and writing the answers.",
  schema: z.strictObject({
    replies: z.boolean(),
    /** What goes out for approval first when an answer takes long; null: nothing does. */
    holdingReply: z
      .string()
      .trim()
      .min(1)
      .max(TASK_HOLDING_REPLY_MAX_CHARACTERS)
      .refine((text) => !text.includes("{{"), "plain text, without {{slots}}")
      .nullable()
      .default(null),
  }),
  defaults: { replies: false, holdingReply: null },
});

/** The section, read straight from D1. */
export async function agentWorkOf(repository: ScopedRepository) {
  const [row] = await repository.select(settings, {
    where: eq(settings.section, agentWorkSection.key),
    limit: 1,
  });
  const parsed = agentWorkSection.schema.safeParse(row?.value);
  return parsed.success ? parsed.data : agentWorkSection.defaults;
}

/** Whether agents do this kind of work on replies. */
export async function agentsDo(repository: ScopedRepository, key: ReplyTaskKey): Promise<boolean> {
  if (!(await agentWorkOf(repository)).replies) return false;
  const [off] = await repository.select(taskTypes, {
    where: and(eq(taskTypes.key, key), isNotNull(taskTypes.archivedAt)),
    limit: 1,
  });
  return off === undefined;
}
