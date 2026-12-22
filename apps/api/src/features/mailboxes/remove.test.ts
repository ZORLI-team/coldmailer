// T-023: removing a mailbox revokes its tokens, wipes its secrets and stops
// its coordinator, so sync and sends stop (AC-F018-4). Moving or pausing its
// enrolments is the sequence engine's, on `credential.removed` (T-039).
import { eq, mailboxes } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import {
  call,
  connectOAuth,
  db,
  FAKE_CLIENT_SECRET,
  instanceLinks,
  member,
  provider,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";

useMailboxesApi();

describe("removing a mailbox", () => {
  it("AC-F018-4 revokes the tokens at the provider, wipes them and stops the coordinator", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(null);
    const as = member(workspaceId);
    const id = await connectOAuth(as, app.id);
    const tokens = (await rowsOf(workspaceId)).secrets;
    expect(tokens).toHaveLength(2);

    const response = await send("DELETE", `/v1/mailboxes/${id}`, as);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ removed: { id, revokedAtProvider: true } });
    expect(provider.revokes).toMatchObject([
      {
        clientId: app.clientId,
        clientSecret: FAKE_CLIENT_SECRET,
      },
    ]);
    expect(provider.revokes[0]?.token).toMatch(/^fake-refresh-/);
    const rows = await rowsOf(workspaceId);
    expect(rows.secrets).toEqual([]);
    expect(rows.credentials).toEqual([]);
    expect(rows.owners.filter((row) => row.resourceId === id)).toEqual([]);
    expect(rows.mailboxes[0]?.removedAt).not.toBeNull();
    expect((await instanceLinks()).filter((link) => link.mailboxId === id)).toEqual([]);
    const removed = rows.events.find((event) => event.type === "credential.removed");
    expect(removed).toMatchObject({
      subject: `mailbox:${id}`,
      actor: as.userId,
      payload: { mailboxId: id, providerAppId: app.id, kind: "oauth", revokedAtProvider: true },
    });
    expect(rows.audit.map((entry) => entry.action)).toContain("mailbox.removed");
    const stub = coordinatorFor(env.MAILBOX_COORDINATOR, id);
    expect((await stub.status())?.health).toBe("stopped");
    expect(await stub.accessToken()).toEqual({ ok: false, reason: "stopped" });
    const listed = await (await call("/v1/mailboxes", as)).json<{ items: unknown[] }>();
    expect(listed.items).toEqual([]);
  });

  it("AC-F018-4 removes an SMTP mailbox and its password; a provider that fails does not stop a removal", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const created = await send("POST", "/v1/mailboxes/smtp", as, smtpBody());
    const { mailbox } = await created.json<{ mailbox: { id: string } }>();
    const smtp = await send("DELETE", `/v1/mailboxes/${mailbox.id}`, as);
    expect(await smtp.json()).toEqual({ removed: { id: mailbox.id, revokedAtProvider: false } });
    expect((await rowsOf(workspaceId)).secrets).toEqual([]);

    const id = await connectOAuth(as, (await providerApp(workspaceId)).id);
    provider.revokeAnswer = new Error("connection reset");
    const oauth = await send("DELETE", `/v1/mailboxes/${id}`, as);
    expect(await oauth.json()).toEqual({ removed: { id, revokedAtProvider: false } });
    expect((await rowsOf(workspaceId)).secrets).toEqual([]);
  });

  it("CR-146 a mailbox stored for Microsoft is still listed, and its owner removes it with its secrets", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await connectOAuth(as, (await providerApp(workspaceId)).id);
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(mailboxes, { provider: "microsoft" }, eq(mailboxes.id, id)),
    ]);
    const listed = await (await call("/v1/mailboxes", as)).json<{ items: unknown[] }>();
    expect(listed.items).toMatchObject([{ id, provider: "microsoft" }]);
    const removed = await send("DELETE", `/v1/mailboxes/${id}`, as);
    expect(await removed.json()).toEqual({ removed: { id, revokedAtProvider: false } });
    expect((await rowsOf(workspaceId)).secrets).toEqual([]);
    const after = await (await call("/v1/mailboxes", as)).json<{ items: unknown[] }>();
    expect(after.items).toEqual([]);
  });

  it("AC-F018-4 only the mailbox's owner removes it; a removed mailbox is gone", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const created = await send("POST", "/v1/mailboxes/smtp", owner, smtpBody());
    const { mailbox } = await created.json<{ mailbox: { id: string } }>();
    const other = await send("DELETE", `/v1/mailboxes/${mailbox.id}`, member(workspaceId));
    expect(other.status).toBe(403);
    expect((await errorOf(other)).code).toBe("mailbox.not_owner");
    expect((await send("DELETE", `/v1/mailboxes/${mailbox.id}`, owner)).status).toBe(200);
    expect((await send("DELETE", `/v1/mailboxes/${mailbox.id}`, owner)).status).toBe(404);
  });
});
