/**
 * What waits to be sent, and when it should go (CR-202). It only reads: the
 * mailboxes' coordinators decide (`objects/mailbox-coordinator/pacing`).
 */
import type { ApiRoute } from "../../http/registry.ts";
import { listWaitingEmailsRoute } from "./http/routes.ts";

export const sendQueueRoutes: readonly ApiRoute[] = [listWaitingEmailsRoute];
