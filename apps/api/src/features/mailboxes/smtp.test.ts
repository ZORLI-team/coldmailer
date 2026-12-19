// T-023: SMTP and IMAP credentials are tested before saving, and only ports
// 465, 587 and 993 are accepted (AC-F018-3). On local D1, with a scripted
// tester standing in for the mail servers.
import type { Id } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  member,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  tester,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";

useMailboxesApi();

const SMTP = "/v1/mailboxes/smtp";

describe("SMTP and IMAP mailboxes", () => {
  it("AC-F018-3 tests both servers before saving, then keeps the password in the vault", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const body = smtpBody({ smtp: { host: "SMTP.Fastmail.example", port: 587 } });
    const response = await send("POST", SMTP, as, body);
    expect(response.status).toBe(201);
    const text = await response.clone().text();
    expect(text).not.toContain(body.password);
    const answer = await response.json<{
      mailbox: Record<string, unknown>;
      reconnected: boolean;
    }>();
    expect(answer).toMatchObject({
      reconnected: false,
      mailbox: {
        address: body.address,
        provider: "smtp",
        visibility: "shared",
        mine: true,
        status: "connected",
      },
    });
    expect(tester.requests).toEqual([
      {
        address: body.address,
        username: body.address,
        password: body.password,
        smtp: { host: "smtp.fastmail.example", port: 587, security: "starttls" },
        imap: { host: "imap.fastmail.example", port: 993, security: "tls" },
      },
    ]);
    const rows = await rowsOf(workspaceId);
    expect(rows.credentials).toMatchObject([
      {
        kind: "password",
        username: body.address,
        smtpHost: "smtp.fastmail.example",
        smtpPort: 587,
        imapHost: "imap.fastmail.example",
        imapPort: 993,
        providerAppId: null,
      },
    ]);
    expect(rows.secrets.map((secret) => secret.name)).toEqual([
      `mailbox.${String(answer.mailbox["id"]).toLowerCase()}.password`,
    ]);
    expect(JSON.stringify(rows)).not.toContain(body.password);
    const events = rows.events.filter((event) => event.subject?.startsWith("mailbox:") === true);
    expect(events.map((event) => event.type)).toEqual([
      "mailbox.connected",
      "credential.connected",
    ]);
    expect(events[0]?.payload).toMatchObject({ provider: "smtp", providerAppId: null });
  });

  it("AC-F018-3 only ports 465, 587 and 993 are accepted; the servers are not asked otherwise", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    for (const ports of [
      { smtp: 25, imap: 993 },
      { smtp: 2525, imap: 993 },
      { smtp: 465, imap: 143 },
      { smtp: 993, imap: 465 },
    ]) {
      const response = await send(
        "POST",
        SMTP,
        as,
        smtpBody({
          smtp: { host: "smtp.example.test", port: ports.smtp },
          imap: { host: "imap.example.test", port: ports.imap },
        }),
      );
      expect(response.status).toBe(400);
      expect((await errorOf(response)).code).toBe("mailbox.port_not_allowed");
    }
    expect(tester.requests).toEqual([]);
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
  });

  it("AC-F018-3 saves nothing when a server refuses the sign-in or cannot be reached", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    tester.answer = { kind: "refused", server: "imap" };
    const refused = await send("POST", SMTP, as, smtpBody());
    expect(refused.status).toBe(422);
    expect(await errorOf(refused)).toMatchObject({
      code: "mailbox.credentials_refused",
      details: { server: "imap" },
    });
    tester.answer = { kind: "unreachable", server: "smtp" };
    const unreachable = await send("POST", SMTP, as, smtpBody());
    expect(await errorOf(unreachable)).toMatchObject({
      code: "mailbox.server_unreachable",
      details: { server: "smtp", host: "smtp.fastmail.example", port: 465 },
    });
    tester.answer = { kind: "maybe" };
    expect((await send("POST", SMTP, as, smtpBody())).status).toBe(502);
    const rows = await rowsOf(workspaceId);
    expect(rows.mailboxes).toEqual([]);
    expect(rows.secrets).toEqual([]);
  });

  it("AC-F018-3 refuses a host that is not a server name, before any test", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const response = await send(
      "POST",
      SMTP,
      member(workspaceId),
      smtpBody({ smtp: { host: "https://smtp.example.test/", port: 465 } }),
    );
    expect(response.status).toBe(400);
    expect(tester.requests).toEqual([]);
  });

  it("CR-139 reconnecting an SMTP mailbox keeps its sends and catch-up syncs going", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const body = smtpBody();
    const first = await (await send("POST", SMTP, as, body)).json<{ mailbox: { id: Id<"mbx"> } }>();
    const mailboxId = first.mailbox.id;
    const stub = coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId);
    expect(await stub.startSync({ mailboxId, workspaceId })).toMatchObject({ stopped: false });
    const again = await send("POST", SMTP, as, body);
    expect(await again.json()).toMatchObject({ reconnected: true });
    expect(await stub.pacing()).toMatchObject({ stopped: false });
  });
});
