/**
 * What waits to be sent, and when it should go (CR-202), and how long a batch
 * would take (CR-203). It only reads: the
 * mailboxes' coordinators decide (`objects/mailbox-coordinator/pacing`).
 */
import type { ApiRoute } from "../../http/registry.ts";
import { estimateSendRoute, listWaitingEmailsRoute } from "./http/routes.ts";

export const sendQueueRoutes: readonly ApiRoute[] = [listWaitingEmailsRoute, estimateSendRoute];
