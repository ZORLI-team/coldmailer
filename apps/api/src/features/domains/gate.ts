/**
 * Whether a mailbox's domain lets it send (AC-F022-1, AC-F022-2,
 * AC-F022-3). The send interface (T-030) and the sequence engine (T-039)
 * ask `sendingAllowed` before every send, after `usableMailbox`:
 *
 * - the mailbox's domain must be a sending domain of the workspace whose
 *   last conclusive check passed MX, SPF, DKIM and DMARC; while it fails,
 *   its mailboxes' sends are paused, and they go again once it passes;
 * - cold email (`cold`) is never sent from the workspace's main domain, nor
 *   from more than MAX_MAILBOXES_PER_DOMAIN mailboxes of one domain (the
 *   first connected keep sending). Replies (`reply`) need only the checks.
 */
import { MAX_MAILBOXES_PER_DOMAIN } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { DOMAIN_ERRORS } from "./errors.ts";
import { mailboxesOn } from "./mailboxes.ts";
import { domainOfAddress } from "./model.ts";
import { findByName, type DomainRow } from "./store.ts";

export type SendPurpose = "cold" | "reply";

export interface SendingRequest {
  workspaceId: Id<"ws">;
  mailboxId: Id<"mbx">;
  /** The mailbox's address. */
  address: string;
  purpose: SendPurpose;
  /** The workspace's main domain (the `sending_domains` settings section), or null. */
  mainDomain: string | null;
}

/** The mailbox's sending domain when it may send; else an AppError saying why not. */
export async function sendingAllowed(db: Database, request: SendingRequest): Promise<DomainRow> {
  const name = domainOfAddress(request.address);
  const details = { mailboxId: request.mailboxId, domain: name };
  const domain = await findByName(db, request.workspaceId, name);
  if (domain === null) throw new AppError(DOMAIN_ERRORS.notAdded, { details });
  if (domain.status !== "passing") throw new AppError(DOMAIN_ERRORS.notPassing, { details });
  if (request.purpose === "reply") return domain;
  if (name === request.mainDomain) throw new AppError(DOMAIN_ERRORS.mainDomain, { details });
  const mailboxes = await mailboxesOn(db, request.workspaceId, name);
  const allowed = mailboxes.slice(0, MAX_MAILBOXES_PER_DOMAIN).map((mailbox) => mailbox.id);
  if (!allowed.includes(request.mailboxId))
    throw new AppError(DOMAIN_ERRORS.tooManyMailboxes, {
      details: { ...details, max: MAX_MAILBOXES_PER_DOMAIN },
    });
  return domain;
}
