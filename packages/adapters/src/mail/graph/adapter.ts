/**
 * The Microsoft 365 mailbox adapter (F-044): sends through Graph with our
 * own MIME, replying with Graph's reply action in the conversation
 * (AC-F044-1); reads changes with delta queries per folder and re-reads
 * threads after a delta token expired; keeps the mailbox's change
 * notification subscription (AC-F044-2). Graph keeps a copy of every sent
 * message in Sent Items itself. It passes the shared contract suite against
 * the fake Graph (AC-F044-4).
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../contract/errors.ts";
import type { MailboxAdapter, MailboxAdapterContext } from "../contract/types.ts";
import { graphApi } from "./api.ts";
import { currentPosition, readChanges } from "./delta.ts";
import type { GraphConfig } from "./manifest.ts";
import { resyncThreads } from "./resync.ts";
import { profileSchema } from "./schemas.ts";
import { sendMail } from "./send.ts";
import {
  reauthorizeSubscription,
  removeSubscription,
  renewSubscription,
  subscribe,
  type GraphSubscriptionInfo,
  type SubscriptionRequest,
} from "./subscriptions.ts";

export interface GraphMailboxAdapter extends MailboxAdapter {
  /** Subscribes to new inbox messages; Graph first validates both URLs. */
  subscribe(request: SubscriptionRequest): Promise<GraphSubscriptionInfo>;
  /** Moves the subscription's expiry; null when Graph no longer has it. */
  renewSubscription(id: string, expiresAt: number): Promise<GraphSubscriptionInfo | null>;
  /** Answers Graph's `reauthorizationRequired`; false when Graph no longer has it. */
  reauthorizeSubscription(id: string): Promise<boolean>;
  removeSubscription(id: string): Promise<void>;
}

export function createGraphAdapter(
  context: MailboxAdapterContext & { readonly config: GraphConfig },
): GraphMailboxAdapter {
  const api = graphApi(context);
  return {
    provider: "microsoft",
    async verify() {
      const profile = await api.json({ url: "/me?$select=id,userPrincipalName" }, profileSchema);
      if (profile === null)
        throw new AppError(MAIL_ERRORS.badResponse, { details: { path: "/me" } });
    },
    send: (mail) => sendMail(api, context, mail),
    currentPosition: () => currentPosition(api, context.now()),
    readChanges: (cursor, options) => readChanges(api, cursor, options, context.now()),
    resync: (threads) => resyncThreads(api, threads, context.now()),
    close: () => Promise.resolve(),
    subscribe: (request) => subscribe(api, request),
    renewSubscription: (id, expiresAt) => renewSubscription(api, id, expiresAt),
    reauthorizeSubscription: (id) => reauthorizeSubscription(api, id),
    removeSubscription: (id) => removeSubscription(api, id),
  };
}
