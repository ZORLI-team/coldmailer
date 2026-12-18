// T-023: one workspace per mailbox address (AC-F018-2), and reconnecting by
// the owner replaces the credentials, never adds them, and makes a mailbox
// that awaited reconnection active again (CR-028). On local D1.
import { and, eq, resourceScopes } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import {
  callback,
  clock,
  connectOAuth,
  db,
  landing,
  member,
  provider,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  start,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";

useMailboxesApi();

const SMTP = "/v1/mailboxes/smtp";

describe("one workspace per address", () => {
  it("AC-F018-2 refuses an OAuth mailbox connected in another workspace, with a clear message, and revokes the new tokens", async () => {
    const first = await provisionedWorkspace();
    const second = await provisionedWorkspace();
    await connectOAuth(member(first.workspaceId), (await providerApp(first.workspaceId)).id);
    const address = provider.address;
    const app = await providerApp(second.workspaceId);
    provider.address = address;
    const { state } = await start(member(second.workspaceId), app.id);
    const query = landing(await callback({ state: state ?? "", code: "fake-code" }));
    expect(query.get("problem")).toBe("mailbox.address_taken");
    expect(provider.revokes).toHaveLength(1);
    expect(provider.revokes[0]?.clientId).toBe(app.clientId);
    const rows = await rowsOf(second.workspaceId);
    expect(rows.mailboxes).toEqual([]);
    expect(rows.secrets).toEqual([]);
    expect(rows.events.filter((event) => event.type.startsWith("mailbox."))).toEqual([]);
  });

  it("AC-F018-2 refuses an SMTP mailbox connected in another workspace, whatever its case", async () => {
    const first = await provisionedWorkspace();
    const second = await provisionedWorkspace();
    const body = smtpBody();
    expect((await send("POST", SMTP, member(first.workspaceId), body)).status).toBe(201);
    const response = await send("POST", SMTP, member(second.workspaceId), {
      ...body,
      address: body.address.toUpperCase(),
    });
    expect(response.status).toBe(409);
    const error = await errorOf(response);
    expect(error.code).toBe("mailbox.address_taken");
    expect(error.message).toContain("already connected in another workspace");
    expect((await rowsOf(second.workspaceId)).secrets).toEqual([]);
  });

  it("AC-F018-2 a removed mailbox's address may be connected in another workspace", async () => {
    const first = await provisionedWorkspace();
    const second = await provisionedWorkspace();
    const as = member(first.workspaceId);
    const body = smtpBody();
    const created = await send("POST", SMTP, as, body);
    const { mailbox } = await created.json<{ mailbox: { id: string } }>();
    expect((await send("DELETE", `/v1/mailboxes/${mailbox.id}`, as)).status).toBe(200);
    expect((await send("POST", SMTP, member(second.workspaceId), body)).status).toBe(201);
  });
});

describe("reconnecting", () => {
  it("AC-F018-1 CR-139 the owner reconnects: tokens replaced in place, the mailbox active again, its place kept", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const as = member(workspaceId);
    const id = await connectOAuth(as, app.id);
    const before = await rowsOf(workspaceId);
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(
          resourceScopes,
          { state: "awaiting_reconnection" },
          and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.resourceId, id)),
        ),
    ]);
    clock.advance(60_000);
    const { state } = await start(as, app.id);
    const query = landing(await callback({ state: state ?? "", code: "fake-code-2" }));
    expect(query.get("connected")).toBe(id);
    expect(query.get("reconnected")).toBe("1");
    const after = await rowsOf(workspaceId);
    expect(after.mailboxes).toHaveLength(1);
    expect(after.mailboxes[0]?.connectedAt).toBe(before.mailboxes[0]?.connectedAt);
    expect(after.secrets.map((secret) => secret.name).sort()).toEqual(
      before.secrets.map((secret) => secret.name).sort(),
    );
    expect(after.secrets[0]?.ciphertext).not.toBe(
      before.secrets.find((secret) => secret.name === after.secrets[0]?.name)?.ciphertext,
    );
    expect(after.owners.find((row) => row.resourceId === id)?.state).toBe("active");
    const reconnected = after.events.filter((event) => event.type === "credential.connected");
    expect(reconnected.map((event) => event.payload)).toMatchObject([
      { reconnect: false },
      { reconnect: true },
    ]);
    expect(after.audit.map((entry) => entry.action)).toContain("mailbox.reconnected");
    const status = await coordinatorFor(env.MAILBOX_COORDINATOR, id).status();
    expect(status?.health).toBe("healthy");
  });

  it("AC-F018-2 another member cannot take over a connected address", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const body = smtpBody();
    expect((await send("POST", SMTP, member(workspaceId), body)).status).toBe(201);
    const response = await send("POST", SMTP, member(workspaceId), body);
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("mailbox.connected_by_another_member");
  });

  it("CR-139 a refused OAuth takeover keeps the new tokens, so the owner's mailbox on the same grant keeps working", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    await connectOAuth(member(workspaceId), app.id);
    const address = provider.address;
    provider.address = address;
    const { state } = await start(member(workspaceId), app.id);
    const query = landing(await callback({ state: state ?? "", code: "fake-code-2" }));
    expect(query.get("problem")).toBe("mailbox.connected_by_another_member");
    expect(provider.revokes).toEqual([]);
  });
});
