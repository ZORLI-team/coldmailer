/**
 * The inbox's address bar (F-028): which mailboxes (`view`, `mailbox`),
 * which label (`filter`), the search words (`q`) and the open `thread`,
 * with defaults and fallbacks for bad values, and the saved-view filters
 * they stand for. Kept apart from the data hooks so the route's search
 * check loads nothing else at start-up (APP_INITIAL_JS_MAX_KB).
 */
import { idPattern } from "@ce/core/id-patterns";
import type { Schemas } from "@ce/client";
import { z } from "zod";

export type SavedView = Schemas.InboxSavedView;
export type ViewFilters = Schemas.InboxViewFilters;
export type InboxView = ViewFilters["view"];
export type InboxFilter = ViewFilters["filter"];

const MAILBOX_ID = idPattern("mbx");
const THREAD_ID = idPattern("thr");

export const DEFAULT_VIEW: InboxView = "all";
export const DEFAULT_FILTER: InboxFilter = "needs_reply";

const FILTERS = [
  "all",
  "needs_reply",
  "needs_review",
  "interested",
  "meeting_request",
  "question",
  "objection",
  "not_now",
  "not_interested",
  "out_of_office",
  "referral",
  "wrong_person",
  "unsubscribe",
  "auto_reply",
  "bounce",
] as const satisfies readonly InboxFilter[];

/** The inbox's address bar: what is shown, and which thread is open. Bad values fall back. */
const searchSchema = z.object({
  view: z.enum(["mine", "team", "all"]).optional().catch(undefined),
  filter: z.enum(FILTERS).optional().catch(undefined),
  mailbox: z.string().regex(MAILBOX_ID).optional().catch(undefined),
  q: z.string().trim().min(1).optional().catch(undefined),
  thread: z.string().regex(THREAD_ID).optional().catch(undefined),
  /** Only the threads assigned to you (CR-139); not part of a saved view. */
  assigned: z.literal("me").optional().catch(undefined),
});

export type InboxSearch = z.infer<typeof searchSchema>;

export function parseInboxSearch(raw: Record<string, unknown>): InboxSearch {
  return searchSchema.parse(raw);
}

/** The filters an address bar stands for, with the defaults filled in. */
export function filtersOf(search: InboxSearch): ViewFilters {
  return {
    view: search.view ?? DEFAULT_VIEW,
    filter: search.filter ?? DEFAULT_FILTER,
    mailboxId: search.mailbox ?? null,
    query: search.q ?? null,
  };
}

/** A saved view's filters; a filter the inbox no longer knows opens All. */
export function savedFilters(saved: SavedView["filters"]): ViewFilters {
  return { ...saved, filter: FILTERS.find((filter) => filter === saved.filter) ?? "all" };
}
