/**
 * The task type that looks whether a win is true (CR-255), such as "the
 * link is live". What to look for is the workspace's own words, from its
 * goal, so the type itself knows no use case.
 */
import { TASK_HOLD_MINUTES } from "../constants/index.ts";
import type { StarterTaskType } from "./starters.ts";

export const CHECK_WIN = "check_win";
/** The fields the product reads of its result. */
export const HOLDS = "holds";
export const SEEN_AT = "link";

export const WIN_TASK_TYPES: readonly StarterTaskType[] = Object.freeze([
  {
    key: CHECK_WIN,
    reads: [HOLDS, SEEN_AT, "note"],
    content: {
      name: "Check that it happened",
      description:
        "Look whether something we worked for is true now, such as a link that should be live. The product keeps the result and asks again later when it is not true yet.",
      guide: [
        "1. Read the details: what should be true, for whom, and how to look.",
        "2. Open the page yourself, now. Do not go by a search result or an earlier note.",
        "3. When it is true, answer true with the page and words copied exactly from it.",
        "4. When you cannot see it, answer not found. That is a good answer: you will be asked again later.",
        "5. Never write to anyone about it. Finish the task.",
      ].join("\n"),
      fields: [
        {
          name: HOLDS,
          label: "It is true",
          kind: "yes_no",
          // Not found is an answer here, and a required field takes none.
          required: false,
          source: true,
          help: "true with the page and words on it that show it. Otherwise not_found: true.",
        },
        {
          name: SEEN_AT,
          label: "Where it is",
          kind: "link",
          required: false,
          source: false,
          help: "The page that shows it, when it is another than the source.",
        },
        {
          name: "note",
          label: "Note",
          kind: "text",
          required: false,
          source: false,
          help: "Anything a person should know, such as a link that carries nofollow.",
        },
      ],
      tools: [],
      approval: "never",
      priority: "low",
      holdMinutes: TASK_HOLD_MINUTES,
      paid: false,
      small: true,
    },
  },
]);
