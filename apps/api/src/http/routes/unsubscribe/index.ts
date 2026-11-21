/**
 * `/u/{token}` (F-023): the unsubscribe link of every cold email.
 * Registered in `src/http/routes/index.ts` under `UNSUBSCRIBE_PATH`.
 */
import type { ApiRoute } from "../../registry.ts";
import { confirmUnsubscribeRoute } from "./confirm.ts";
import { CONFIRM_FIELD, CONFIRM_VALUE, PAGE_HEADERS, renderUnsubscribePage } from "./page.ts";
import { showUnsubscribeRoute } from "./show.ts";

export { renderUnsubscribePage, type UnsubscribePage } from "./page.ts";

/** The same pages for `/u/` on tracking hosts (T-060, `features/suppression/hosts/`). */
export const unsubscribePages = Object.freeze({
  page: renderUnsubscribePage,
  headers: PAGE_HEADERS,
  confirmField: CONFIRM_FIELD,
  confirmValue: CONFIRM_VALUE,
});

export const unsubscribeRoutes: readonly ApiRoute[] = [
  showUnsubscribeRoute,
  confirmUnsubscribeRoute,
];
