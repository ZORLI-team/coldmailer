/**
 * Unsubscribe links on tracking hosts (F-045, T-060): `/u/{token}` served
 * on the workspace's tracking domain, registered in
 * `src/http/routes/index.ts` with `trackingHostRoutes.define`.
 */
export {
  UNSUBSCRIBE_HOST_PATH,
  unsubscribeHostHandler,
  type UnsubscribeHostPage,
  type UnsubscribeHostPages,
} from "./serve.ts";
