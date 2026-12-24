/**
 * Improving task types (CR-185): the event handler, registered in
 * `src/events/handlers/index.ts`. `task.finished` and `task.failed`: when
 * enough tasks of the type ended, an agent is asked for a suggestion.
 * Idempotent: a type has one unfinished task to improve it, and the next is
 * counted from it.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { taskContextOf } from "../replies/handlers.ts";

export const IMPROVE_HANDLER = "tasks.type_to_improve";

const ended = z.object({ taskId: idSchema("tsk") });

export const typeToImprove = (): EventHandler =>
  Object.freeze({
    name: IMPROVE_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { taskId } = parseWith(ended, event.payload, { source: `${event.type} payload` });
      const [{ findTask }, { askWhenDue }] = await Promise.all([
        import("../change.ts"),
        import("./ask.ts"),
      ]);
      const work = await taskContextOf(event, context);
      const task = await findTask(work, taskId, null);
      if (task !== null) await askWhenDue(work, task);
    },
  });
