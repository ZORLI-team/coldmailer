/**
 * The work waiting beside Inbox, Review and Tasks in the navigation (CR-150), as the
 * design system's NavItem was drawn to show it. Nothing shows at zero or
 * while a number is unknown; a screen reader hears what the number counts.
 */
import { countWords, useWorkWaiting } from "../../lib/work-waiting.ts";
import { st } from "./messages.ts";

export interface NavCount {
  count?: number;
  countLabel?: string;
}

export function useNavCounts(): (section: string) => NavCount {
  const { replies, firstEmails, tasks } = useWorkWaiting();
  return (section) => {
    if (section === "inbox" && replies !== null && replies > 0)
      return { count: replies, countLabel: st("navCount.inbox", { count: String(replies) }) };
    if (section === "tasks" && tasks !== null && tasks > 0)
      return { count: tasks, countLabel: st("navCount.tasks", { count: String(tasks) }) };
    const reviews = firstEmails?.items.length ?? 0;
    if (section === "review" && reviews > 0)
      return {
        count: reviews,
        countLabel: st("navCount.review", {
          count: countWords(reviews, firstEmails?.more === true),
        }),
      };
    return {};
  };
}
