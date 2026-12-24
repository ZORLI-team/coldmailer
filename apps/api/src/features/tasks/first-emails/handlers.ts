/**
 * First emails as tasks (CR-185): the event handlers, registered in
 * `src/events/handlers/index.ts`.
 *
 * - `research.completed`: a company that fits: one task for each person;
 * - `task.finished`: the email goes to Review;
 * - `research.started`: a company is researched again: the work its earlier
 *   run asked for is cancelled.
 *
 * Idempotent: a person has one task and one email for each run.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { and, eq, isNotNull, notInArray, researchBriefs, tasks } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { taskContextOf } from "../replies/handlers.ts";

export const FIRST_EMAIL_HANDLERS = Object.freeze({
  asked: "tasks.first_emails_to_write",
  written: "tasks.first_email_written",
  outdated: "tasks.outdated_research_work",
});

const run = z.object({ companyId: idSchema("co"), runId: idSchema("cor") });
const finished = z.object({ taskId: idSchema("tsk"), companyId: idSchema("co").nullable() });

export const firstEmailsToWrite = (): EventHandler =>
  Object.freeze({
    name: FIRST_EMAIL_HANDLERS.asked,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(run, event.payload, { source: "research.completed payload" });
      const [{ agentsDo }, { askForFirstEmails }] = await Promise.all([
        import("../replies/setting.ts"),
        import("./add.ts"),
      ]);
      if (!(await agentsDo(context.repository, WRITE_FIRST_EMAIL))) return;
      await askForFirstEmails(await taskContextOf(event, context), payload);
    },
  });

export const firstEmailWritten = (): EventHandler =>
  Object.freeze({
    name: FIRST_EMAIL_HANDLERS.written,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(finished, event.payload, { source: "task.finished payload" });
      if (payload.companyId === null) return;
      const [{ findTask }, { typeKeyOf }, { saveFirstEmail }] = await Promise.all([
        import("../change.ts"),
        import("../replies/material.ts"),
        import("./finish.ts"),
      ]);
      const work = await taskContextOf(event, context);
      const task = await findTask(work, payload.taskId, null);
      if (task === null || (await typeKeyOf(work, task)) !== WRITE_FIRST_EMAIL) return;
      await saveFirstEmail(work, task);
    },
  });

export const outdatedWorkEnder = (): EventHandler =>
  Object.freeze({
    name: FIRST_EMAIL_HANDLERS.outdated,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { companyId } = parseWith(run, event.payload, { source: "research.started payload" });
      const { cancelTasks } = await import("../replies/list.ts");
      const { repository } = context;
      await cancelTasks(
        await taskContextOf(event, context),
        and(
          eq(tasks.companyId, companyId),
          isNotNull(tasks.runId),
          // Each persona's newest run of the company still counts.
          notInArray(
            tasks.runId,
            repository.values(
              researchBriefs,
              researchBriefs.runId,
              eq(researchBriefs.companyId, companyId),
            ),
          ),
        ),
        "researched_again",
      );
    },
  });
