/**
 * The send interface's Workers test harness, on the coordinator's (local D1
 * with the migrations, a fake clock far ahead of real time, recording
 * queues, a random MASTER_KEY, provisioned workspaces): the fake Gmail and
 * the fake SMTP and IMAP servers from @ce/testing in place of the network,
 * mailboxes stored as T-023 stores them on a sending domain that passes
 * (or not), and the rows, events and R2 copies tests read. Fake values
 * only; no real mail host is reached.
 */
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import {
  asc,
  eq,
  mailboxCredentials,
  mailboxes,
  messages,
  outboxEvents,
  resourceScopes,
  sendingDomains,
} from "@ce/db";
import { createFakeGmail } from "@ce/testing/fakes/gmail";
import { createFakeMailServers } from "@ce/testing/fakes/smtp-imap";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { coordinatorFor } from "../../../objects/mailbox-coordinator/client.ts";
import {
  clock,
  db,
  providerApp,
  provisionedWorkspace,
  queues,
  runtime,
  useCoordinator,
  vault,
} from "../../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import { saveMailboxTokens } from "../../../objects/mailbox-coordinator/tokens.ts";
import { randomMasterKey } from "../../../platform/vault/fixtures/vault.ts";
import { passwordNameOf } from "../../mailboxes/index.ts";
import type { OutboundMessage } from "../model.ts";
import { setMailNetwork, type MailNetwork } from "../network.ts";
import type { SendContext } from "../send.ts";

export { clock, db, provisionedWorkspace, queues, vault };
export const API_BASE = "https://api.zorli.example";
export const masterKey = randomMasterKey();
export const gmail = createFakeGmail({ clock });
export const servers = createFakeMailServers({ clock });
export const logs: string[] = [];

export function useSend(): void {
  useCoordinator();
  let previous: MailNetwork | null = null;
  beforeAll(() => {
    previous = setMailNetwork({
      fetch: gmail.fetch,
      connect: (address, options) => servers.connect(address, options),
    });
  });
  afterAll(() => {
    if (previous !== null) setMailNetwork(previous);
  });
}

/** What `send` runs with: the harness's runtime, vault and MASTER_KEY, and the test's R2. */
export function sendContext(overrides: Partial<SendContext> = {}): SendContext {
  return {
    runtime: runtime(),
    logger: createLogger({ correlationId: newId("cor"), sink: (_level, line) => logs.push(line) }),
    vault: vault(),
    blobs: env.BLOBS,
    coordinators: env.MAILBOX_COORDINATOR,
    masterKey,
    baseUrl: API_BASE,
    ...overrides,
  };
}

/** A unique domain for one test. */
export function uniqueDomain(label = "outreach"): string {
  return `${label}-${crypto.randomUUID().slice(0, 8)}.example`;
}

/** The workspace's sending domain, passing its checks unless `status` says otherwise. */
export async function sendingDomain(
  workspaceId: Id<"ws">,
  domain: string,
  status: "passing" | "failing" | "pending" = "passing",
): Promise<void> {
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).insert(sendingDomains, {
      id: newId("dom"),
      domain,
      dkimSelector: null,
      status,
      checks: null,
      checkedAt: clock.now(),
      failingSince: status === "failing" ? clock.now() : null,
      addedBy: "usr_owner",
    }),
  ]);
}

async function storeMailbox(
  workspaceId: Id<"ws">,
  address: string,
  provider: "google" | "smtp",
  providerAppId: Id<"app"> | null = null,
): Promise<Id<"mbx">> {
  const id = newId("mbx");
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.insert(mailboxes, {
      id,
      address,
      displayName: "Sam Rivera",
      provider,
      providerAppId,
      providerAppScope: providerAppId === null ? null : "workspace",
      connectedBy: "usr_owner",
      connectedAt: clock.now(),
    }),
    workspace.insert(resourceScopes, {
      resourceType: "mailbox",
      resourceId: id,
      ownerId: "usr_owner",
      scope: "shared",
      state: "active",
    }),
  ]);
  clock.advance(1);
  return id;
}

export interface TestMailbox {
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: Id<"mbx">;
  readonly address: string;
  readonly domain: string;
}

/** An SMTP and IMAP mailbox on a passing domain, with an account on the fake mail host. */
export async function smtpMailbox(
  workspaceId: Id<"ws">,
  options: { domain?: string; domainStatus?: "passing" | "failing" | null } = {},
): Promise<TestMailbox> {
  const domain = options.domain ?? uniqueDomain();
  const address = `sam@${domain}`;
  const password = `fake-password-${crypto.randomUUID()}`;
  servers.addAccount({ address, password });
  const mailboxId = await storeMailbox(workspaceId, address, "smtp");
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).insert(mailboxCredentials, {
      mailboxId,
      kind: "password",
      providerAppId: null,
      scopes: null,
      username: address,
      smtpHost: servers.smtpHost,
      smtpPort: 587,
      imapHost: servers.imapHost,
      imapPort: 993,
    }),
  ]);
  await vault()
    .forWorkspace(workspaceId)
    .put(passwordNameOf(mailboxId), password, { actor: "usr_owner", correlationId: newId("cor") });
  if (options.domainStatus !== null) await sendingDomain(workspaceId, domain, options.domainStatus);
  return { workspaceId, mailboxId, address, domain };
}

/** A Gmail mailbox on a passing domain: the fake Google's tokens in the vault, tracked. */
export async function gmailMailbox(workspaceId: Id<"ws">): Promise<TestMailbox> {
  const domain = uniqueDomain("gmail");
  const address = `sam@${domain}`;
  gmail.addAccount({ address, name: "Sam Rivera" });
  const client = gmail.addClient();
  const tokens = gmail.grant(address, { clientId: client.clientId });
  const app = await providerApp(workspaceId);
  const providerAppId = app.id as Id<"app">;
  const mailboxId = await storeMailbox(workspaceId, address, "google", providerAppId);
  await saveMailboxTokens(
    vault().forWorkspace(workspaceId),
    mailboxId,
    { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
    { actor: "usr_owner", correlationId: newId("cor") },
  );
  await coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId).track({
    mailboxId,
    workspaceId,
    provider: "google",
    providerAppId,
    providerAppScope: "workspace",
    scopes: ["https://www.googleapis.com/auth/gmail.send"],
    expiresAt: clock.now() + MS_PER_HOUR,
    correlationId: newId("cor"),
  });
  await sendingDomain(workspaceId, domain);
  return { workspaceId, mailboxId, address, domain };
}

/** A unique prospect address. */
export function prospect(label = "priya"): string {
  return `${label}.${crypto.randomUUID().slice(0, 8)}@northwind.example`;
}

/** A cold first email to one prospect from `mailbox`, under a fresh idempotency key. */
export function coldEmail(
  mailbox: TestMailbox,
  overrides: Partial<OutboundMessage> = {},
): OutboundMessage {
  return {
    workspaceId: mailbox.workspaceId,
    mailboxId: mailbox.mailboxId,
    idempotencyKey: `enr_test:${crypto.randomUUID()}:1`,
    purpose: "cold",
    firstEmail: true,
    to: [{ address: prospect(), name: "Priya Shah" }],
    template: {
      kind: "inline",
      subject: "{{company}} supplier payments",
      body: "Hi {{first_name}},\n\n{{ai:opener}}\n\nWorth a short call next week?",
    },
    values: {
      data: { company: "Northwind", first_name: "Priya" },
      ai: { opener: "Saw Northwind moved its supplier payments to weekly runs." },
    },
    actor: "system",
    correlationId: newId("cor"),
    ...overrides,
  };
}

/** The workspace's message rows, oldest first. */
export async function messageRows(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(messages, { orderBy: [asc(messages.createdAt), asc(messages.id)] });
}

/** The workspace's send events, oldest first. */
export async function sendEvents(workspaceId: Id<"ws">) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
  return rows.filter((row) =>
    ["send.requested", "send.blocked", "message.sent", "send.failed"].includes(row.type),
  );
}

export async function messageRow(workspaceId: Id<"ws">, id: string) {
  const [row] = await db()
    .forWorkspace(workspaceId)
    .select(messages, { where: eq(messages.id, id) });
  return row;
}
