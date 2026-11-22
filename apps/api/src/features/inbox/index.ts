/**
 * The unified inbox (F-028): one list over every mailbox a member may read
 * (`inbox_threads`, kept by the handlers in `handlers.ts`), filter counts
 * from counters the same handlers keep, FTS5 search with operators, saved
 * views, and live updates through the workspace's WorkspaceLive object.
 * Thread content is returned only after `authorizeContentRead` (CR-028).
 * For the features that follow: the inbox screens (T-037) read these
 * routes; `PUT /v1/threads/{id}/intent` is how a person picks an intent.
 */
export { INBOX_FILTERS, NO_REPLY_INTENTS, reindexThread, type InboxFilter } from "./counters.ts";
export { INBOX_ERRORS } from "./errors.ts";
export { filterCounts } from "./filter-counts.ts";
export { INBOX_HANDLERS, labelIndexer, liveNotifier, threadIndexer } from "./handlers.ts";
export {
  LIVE_PATH,
  liveRoutes,
  savedViewRoutes,
  searchRoutes,
  setInboxClock,
  threadRoutes,
  THREADS_LABEL,
  THREADS_READ,
} from "./http/index.ts";
export { listThreads, threadPageQuery, type ThreadPage } from "./list.ts";
export { parseSearch, fullTextQuery, SEARCH_INDEX } from "./search.ts";
export { INBOX_VIEWS, visibleMailboxes, type VisibleMailbox } from "./visible.ts";
