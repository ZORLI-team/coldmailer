/**
 * What a workspace's agents do in place of the built-in AI (CR-185): the
 * `agent_work` settings section. Agents read and answer replies and research
 * companies from the start (CR-186); switching the setting or one task type
 * off gives that step back to the built-in AI until that AI is removed.
 */
import { TASK_HOLDING_REPLY_MAX_CHARACTERS } from "@ce/core/constants";
import { RESEARCH_COMPANY, WRITE_FIRST_EMAIL, type ReplyTaskKey } from "@ce/core/tasks";
import { and, eq, isNotNull, settings, taskTypes, type ScopedRepository } from "@ce/db";
import { z } from "zod";
import { defineSettingsSection } from "../../../platform/settings/index.ts";

export const agentWorkSection = defineSettingsSection({
  key: "agent_work",
  scope: "workspace",
  description:
    "What the workspace's own agents do as tasks in place of the built-in AI: reading replies, writing the answers, and researching companies.",
  schema: z.strictObject({
    replies: z.boolean().default(true),
    /** Researching companies, and writing the first emails to those that fit. */
    research: z.boolean().default(true),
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
  defaults: { replies: true, research: true, holdingReply: null },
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

const ABOUT_COMPANIES = [RESEARCH_COMPANY, WRITE_FIRST_EMAIL] as const;
const isAboutCompanies = (key: string): boolean =>
  (ABOUT_COMPANIES as readonly string[]).includes(key);

/** Whether agents do this kind of work. */
export async function agentsDo(
  repository: ScopedRepository,
  key: ReplyTaskKey | (typeof ABOUT_COMPANIES)[number],
): Promise<boolean> {
  const { replies, research } = await agentWorkOf(repository);
  if (!(isAboutCompanies(key) ? research : replies)) return false;
  const [off] = await repository.select(taskTypes, {
    where: and(eq(taskTypes.key, key), isNotNull(taskTypes.archivedAt)),
    limit: 1,
  });
  return off === undefined;
}
