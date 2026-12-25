/**
 * What waits to be sent, and when it should go (CR-202), and how long a batch
 * would take (CR-203),
 * and everyone's emails over time (CR-206). It only reads: the
 * mailboxes' coordinators decide (`objects/mailbox-coordinator/pacing`).
 */
import type { ApiRoute } from "../../http/registry.ts";
import { estimateSendRoute, listWaitingEmailsRoute, sendScheduleRoute } from "./http/routes.ts";

export const sendQueueRoutes: readonly ApiRoute[] = [
  listWaitingEmailsRoute,
  estimateSendRoute,
  sendScheduleRoute,
];
