/** How a rule reads in the list (CR-185): when it runs, what it adds, and what came of it last. */
import type { Ages } from "../../../../lib/ages.ts";
import type { TaskRule } from "../queries.ts";
import { trw } from "./messages.ts";

function whenOf({ start, labels, wantsToSee, waitDays }: TaskRule): string {
  if (start === "no_answer") return trw("when.no_answer", { days: waitDays });
  if (start !== "reply_labelled") return trw(`when.${start}`);
  const listed = new Intl.ListFormat("en", { type: "disjunction" }).format(labels);
  if (labels.length === 0) return trw(wantsToSee ? "when.wantsToSee" : "when.reply_labelled");
  return trw(wantsToSee ? "when.wantsToSeeLabels" : "when.labels", { labels: listed });
}

export function summaryOf(rule: TaskRule): string {
  const count = rule.steps.length;
  return [
    whenOf(rule),
    count === 1 ? trw("does.one") : trw("does.many", { count }),
    ...(rule.askFirst ? [trw("does.askFirst")] : []),
  ].join(" ");
}

/** Null for a rule nothing has started yet. */
export function activityOf({ on, today, perDay, last }: TaskRule, { moment }: Ages): string | null {
  if (last === null) return null;
  return [
    trw(`last.${last.outcome}`, { time: moment(last.at) }),
    ...(on ? [trw("today", { count: today, limit: perDay })] : []),
  ].join(" ");
}
