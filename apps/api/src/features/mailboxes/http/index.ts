/** The mailboxes API (F-018), registered at `/v1/mailboxes` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { oauthCallbackRoute } from "./callback-route.ts";
import {
  connectOptionsRoute,
  connectSmtpRoute,
  listMailboxesRoute,
  removeMailboxRoute,
  startOAuthRoute,
} from "./routes.ts";

export { MAILBOXES_CONNECT, MAILBOXES_READ } from "./routes.ts";
export { setMailboxesClock } from "./context.ts";

export const mailboxRoutes: readonly ApiRoute[] = [
  listMailboxesRoute,
  connectOptionsRoute,
  startOAuthRoute,
  oauthCallbackRoute,
  connectSmtpRoute,
  removeMailboxRoute,
];
