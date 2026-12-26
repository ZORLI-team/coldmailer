/**
 * Two more mailboxes on the demo's sending domain (T-040), so the Mailboxes
 * screen shows the states a workspace meets: `alex@` waits for its owner to
 * reconnect it (its sends are paused; Reconnect needed), and `hello@`, a
 * newer shared mailbox, is still on the ramp. Both are SMTP and IMAP on the
 * demo's `.example` servers with no stored password, shared with the
 * workspace and owned by its owner. Today's sends and bounces live in each
 * mailbox's coordinator, which the seed cannot write. Rewritten on every seed.
 */
import { createIdFactory, type Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { and, eq, mailboxCredentials, mailboxes, resourceScopes, type ScopedQuery } from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import { DEMO_MAIL_SERVERS, type DemoWriteContext, type DemoWriter } from "./writers.ts";

interface TeamMailbox {
  /** The byte the deterministic id is made from. */
  idByte: number;
  localPart: string;
  displayName: string;
  /** How many days before the seed it was connected. */
  connectedAgo: number;
  state: "active" | "awaiting_reconnection";
}

export const TEAM_MAILBOXES: readonly TeamMailbox[] = [
  {
    idByte: 3,
    localPart: "alex",
    displayName: "Alex Rivera",
    connectedAgo: 41,
    state: "awaiting_reconnection",
  },
  {
    idByte: 4,
    localPart: "hello",
    displayName: "Brightside team",
    connectedAgo: 3,
    state: "active",
  },
];

/** A team mailbox's id: the same on every run. */
export function teamMailboxId(idByte: number): Id<"mbx"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(idByte) })("mbx");
}

export const teamMailboxesWriter: DemoWriter = {
  name: "team_mailboxes",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const domain = data.sender.email.slice(data.sender.email.lastIndexOf("@") + 1).toLowerCase();
    const queries: ScopedQuery<unknown>[] = [];
    for (const mailbox of TEAM_MAILBOXES) {
      const id = teamMailboxId(mailbox.idByte);
      const address = `${mailbox.localPart}@${domain}`;
      queries.push(
        workspace.delete(mailboxCredentials, eq(mailboxCredentials.mailboxId, id)),
        workspace.delete(mailboxes, eq(mailboxes.id, id)),
        workspace.delete(
          resourceScopes,
          and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.resourceId, id)),
        ),
        workspace.insert(mailboxes, {
          id,
          address,
          displayName: mailbox.displayName,
          provider: "smtp",
          providerAppId: null,
          providerAppScope: null,
          connectedBy: target.ownerId,
          connectedAt: now - mailbox.connectedAgo * MS_PER_DAY,
        }),
        workspace.insert(mailboxCredentials, {
          mailboxId: id,
          kind: "password",
          providerAppId: null,
          scopes: null,
          username: address,
          smtpHost: DEMO_MAIL_SERVERS.smtp.host,
          smtpPort: DEMO_MAIL_SERVERS.smtp.port,
          imapHost: DEMO_MAIL_SERVERS.imap.host,
          imapPort: DEMO_MAIL_SERVERS.imap.port,
        }),
        workspace.insert(resourceScopes, {
          resourceType: "mailbox",
          resourceId: id,
          ownerId: target.ownerId,
          scope: "shared",
          state: mailbox.state,
        }),
      );
    }
    for (const query of queries) context.uow.add(query);
    // Each mailbox, its credential and its ownership row.
    return TEAM_MAILBOXES.length * 3;
  },
};
