/**
 * How a workspace's agents do its work (CR-185): the `agent_work` settings
 * section holds the reply that goes out while an answer takes long. Agents
 * read and answer replies, research companies and write first emails in
 * every workspace (CR-186); switching one of those task types off leaves
 * that step to a person.
 */
import { TASK_HOLDING_REPLY_MAX_CHARACTERS } from "@ce/core/constants";
import type {
  CHECK_WIN,
  NUDGE_QUIET,
  RESEARCH_COMPANY,
  ReplyTaskKey,
  WRITE_FIRST_EMAIL,
} from "@ce/core/tasks";
import { and, eq, isNotNull, settings, taskTypes, type ScopedRepository } from "@ce/db";
import { z } from "zod";
import { defineSettingsSection } from "../../../platform/settings/index.ts";

export const agentWorkSection = defineSettingsSection({
  key: "agent_work",
  scope: "workspace",
  description:
    "How the workspace's own agents do its work: the short reply that waits for approval first when an answer takes long.",
  schema: z.strictObject({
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
  defaults: { holdingReply: null },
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

/** The work of the product's own that agents do: each is a task type that can be switched off. */
type AgentWork =
  | ReplyTaskKey
  | typeof NUDGE_QUIET
  | typeof RESEARCH_COMPANY
  | typeof WRITE_FIRST_EMAIL
  | typeof CHECK_WIN;

/** Whether agents do this kind of work: its task type is not switched off. */
export async function agentsDo(repository: ScopedRepository, key: AgentWork): Promise<boolean> {
  const [off] = await repository.select(taskTypes, {
    where: and(eq(taskTypes.key, key), isNotNull(taskTypes.archivedAt)),
    limit: 1,
  });
  return off === undefined;
}
