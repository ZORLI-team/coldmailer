/**
 * The rules' event handler (CR-185), registered in
 * `src/events/handlers/index.ts` for each event that can start one. An
 * answer an agent writes waits for what a rule adds, so drafting runs the
 * rules for its reply first; running them twice adds nothing twice.
 */
import type { EventEnvelope } from "@ce/core/events";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";

export const RULE_EVENTS = Object.freeze([
  "triage.completed",
  "company.scored",
  "follow_up.due",
  "meeting.booked",
  "enrollment.completed",
] as const);

export const ruleRunner = (): EventHandler =>
  Object.freeze({
    name: "tasks.rules_run",
    async handle(event: EventEnvelope, context: HandlerContext) {
      // Loaded on first use: the event runtime imports the handler registry.
      const [{ taskContextOf }, { triggerOf }, { runRules }] = await Promise.all([
        import("../replies/handlers.ts"),
        import("./triggers.ts"),
        import("./run.ts"),
      ]);
      const work = await taskContextOf(event, context);
      const trigger = await triggerOf(work, event);
      if (trigger !== null) await runRules(work, trigger);
    },
  });
