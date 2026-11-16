/**
 * `/u/{token}` (F-023): the unsubscribe link of every cold email.
 * Registered in `src/http/routes/index.ts` under `UNSUBSCRIBE_PATH`.
 */
import type { ApiRoute } from "../../registry.ts";
import { confirmUnsubscribeRoute } from "./confirm.ts";
import { showUnsubscribeRoute } from "./show.ts";

export { renderUnsubscribePage, type UnsubscribePage } from "./page.ts";

export const unsubscribeRoutes: readonly ApiRoute[] = [
  showUnsubscribeRoute,
  confirmUnsubscribeRoute,
];
