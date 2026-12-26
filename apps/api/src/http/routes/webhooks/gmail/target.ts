/**
 * Which mailbox a verified Gmail push is about. The endpoint names the
 * provider app whose Pub/Sub subscription pushes (a workspace's own app, or
 * the instance's); the push names the mailbox's address. The app must be a
 * Google app with push turned on (a Pub/Sub topic); the mailbox must be
 * connected through it. An instance app's mailboxes live in many
 * workspaces: they are found through the instance's links to the app
 * (T-023), a page of MAILBOXES_MAX at a time.
 */
import { MAILBOXES_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { and, asc, eq, gt, mailboxAppLinks, type Database } from "@ce/db";
import {
  byAddressQuery,
  findByAddress,
  type MailboxRow,
} from "../../../../features/mailboxes/store.ts";
import { findApp, type ProviderAppRow } from "../../../../features/provider-apps/index.ts";

export interface PushTarget {
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: Id<"mbx">;
}

/** The app, when it is a Google app with a Pub/Sub topic. */
export async function pushApp(
  db: Database,
  account: Id<"ws"> | null,
  providerAppId: Id<"app">,
): Promise<ProviderAppRow | null> {
  const app = await findApp(db, account, providerAppId);
  return app?.provider === "google" && app.pubsubTopic !== null ? app : null;
}

function targetOf(
  workspaceId: Id<"ws">,
  mailbox: MailboxRow | null | undefined,
  providerAppId: Id<"app">,
): PushTarget | null {
  if (mailbox?.provider !== "google" || mailbox.providerAppId !== providerAppId) return null;
  return { workspaceId, mailboxId: mailbox.id as Id<"mbx"> };
}

async function inWorkspace(
  db: Database,
  workspaceId: Id<"ws">,
  providerAppId: Id<"app">,
  address: string,
): Promise<PushTarget | null> {
  return targetOf(workspaceId, await findByAddress(db, workspaceId, address), providerAppId);
}

async function viaInstanceLinks(
  db: Database,
  providerAppId: Id<"app">,
  address: string,
): Promise<PushTarget | null> {
  let after = "";
  for (;;) {
    const links = await db.forInstance().select(mailboxAppLinks, {
      where: and(
        eq(mailboxAppLinks.providerAppId, providerAppId),
        gt(mailboxAppLinks.mailboxId, after),
      ),
      orderBy: [asc(mailboxAppLinks.mailboxId)],
      limit: MAILBOXES_MAX,
    });
    // One round trip a page, however many workspaces it names (CR-223).
    const ids = [...new Set(links.map((link) => link.mailboxWorkspaceId as Id<"ws">))];
    const [first, ...rest] = ids.map((id) => byAddressQuery(db, id, address));
    const pages = first === undefined ? [] : await db.batch([first, ...rest]);
    for (const [at, [mailbox]] of pages.entries()) {
      const workspaceId = ids[at];
      const found =
        workspaceId === undefined ? null : targetOf(workspaceId, mailbox, providerAppId);
      if (found !== null && links.some((link) => link.mailboxId === found.mailboxId)) return found;
    }
    const last = links.at(-1);
    if (last === undefined || links.length < MAILBOXES_MAX) return null;
    after = last.mailboxId;
  }
}

/** The connected mailbox of the app with this address (lower case), or null. */
export function pushTarget(
  db: Database,
  account: Id<"ws"> | null,
  providerAppId: Id<"app">,
  address: string,
): Promise<PushTarget | null> {
  return account === null
    ? viaInstanceLinks(db, providerAppId, address)
    : inWorkspace(db, account, providerAppId, address);
}
