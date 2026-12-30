/** What a look at a win leads to once its task ends (CR-255), registered in `src/events/handlers/index.ts`. */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, wins } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { taskContextOf } from "../tasks/replies/handlers.ts";

export const WIN_HANDLERS = Object.freeze({ checked: "wins.checked" });

const aboutTask = z.object({ taskId: idSchema("tsk") });

export const winChecked = (): EventHandler =>
  Object.freeze({
    name: WIN_HANDLERS.checked,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { taskId } = parseWith(aboutTask, event.payload, { source: `${event.type} payload` });
      const [waits] = await context.repository.select(wins, {
        where: eq(wins.taskId, taskId),
        limit: 1,
      });
      if (waits === undefined) return;
      const [{ findTask }, { checkEnded }] = await Promise.all([
        import("../tasks/change.ts"),
        import("./checks.ts"),
      ]);
      const work = await taskContextOf(event, context);
      const task = await findTask(work, taskId, null);
      if (task !== null) await checkEnded(work, task);
    },
  });
