// T-023: every mailbox route names its permission, changes holding a password
// or removing a mailbox need a recent sign-in (CL-SEC-01); no token or
// password reaches an answer, a log line, the audit log or an event
// (CL-SEC-02); members see their own mailboxes and the shared ones only
// (AC-F013-1); the events are registered with strict id-only payloads.
import { getEvent } from "@ce/core/events";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  call,
  callback,
  checked,
  connectOAuth,
  coordinatorLogs,
  landing,
  logs,
  member,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  start,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";
import { exchanged, provider } from "./fixtures/scripted.ts";

useMailboxesApi();

describe("mailbox security", () => {
  it("CL-SEC-01 each route names its permission; a password or a removal needs a recent sign-in", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    checked.length = 0;
    await call("/v1/mailboxes", as);
    await call("/v1/mailboxes/connect-options", as);
    await send("POST", "/v1/mailboxes/oauth/start", as, {
      providerAppId: "app_01JD0000000000000000000009",
      visibility: "personal",
    });
    await send("POST", "/v1/mailboxes/smtp", as, smtpBody());
    expect(checked).toEqual([
      "resources.read",
      "mailboxes.connect",
      "mailboxes.connect",
      "mailboxes.connect",
    ]);
    const denied = await send(
      "POST",
      "/v1/mailboxes/smtp",
      { ...as, deny: "mailboxes.connect" },
      smtpBody(),
    );
    expect(denied.status).toBe(403);
    const stale = await send("POST", "/v1/mailboxes/smtp", { ...as, stale: true }, smtpBody());
    expect((await errorOf(stale)).code).toBe("auth.recent_sign_in_required");
    const id = (await rowsOf(workspaceId)).mailboxes[0]?.id ?? "";
    const removal = await send("DELETE", `/v1/mailboxes/${id}`, { ...as, stale: true });
    expect(removal.status).toBe(403);
    expect((await rowsOf(workspaceId)).mailboxes[0]?.removedAt).toBeNull();
  });

  it("CR-123 SEC-2 a sign-in that comes back in another person's browser, or none, connects nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const starter = member(workspaceId);
    const app = await providerApp(workspaceId);
    for (const browser of [member(workspaceId), null]) {
      provider.answers.push(exchanged(provider.address));
      const { state } = await start(starter, app.id);
      const landed = landing(await callback({ state: state ?? "", code: "fake-code" }, browser));
      expect(landed.get("problem")).toBe("mailbox.oauth_other_person");
      expect(landed.get("connected")).toBeNull();
    }
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
  });

  it("CL-SEC-02 no token or password reaches an answer, a log line, the audit log or an event", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const answer = exchanged(provider.address) as { accessToken: string; refreshToken: string };
    provider.answers.push(answer);
    const app = await providerApp(workspaceId);
    const { state } = await start(as, app.id);
    const landed = await callback({ state: state ?? "", code: "fake-code" });
    const body = smtpBody();
    const smtp = await send("POST", "/v1/mailboxes/smtp", as, body);
    const listed = await call("/v1/mailboxes", as);
    const secrets = [answer.accessToken, answer.refreshToken, body.password];
    const rows = await rowsOf(workspaceId);
    const seen = [
      landed.headers.get("Location") ?? "",
      await smtp.text(),
      await listed.text(),
      JSON.stringify(logs),
      coordinatorLogs.join("\n"),
      JSON.stringify(rows.audit),
      JSON.stringify(rows.events),
      JSON.stringify(rows.mailboxes),
      JSON.stringify(rows.credentials),
    ].join("\n");
    for (const secret of secrets) expect(seen).not.toContain(secret);
    expect(JSON.stringify(rows.events)).not.toContain(provider.address);
  });

  it("AC-F013-1 a member sees their own mailboxes and the shared ones, not another's private one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const sam = member(workspaceId);
    const ada = member(workspaceId);
    const app = await providerApp(workspaceId);
    const mine = await connectOAuth(sam, app.id, "personal");
    const shared = await connectOAuth(ada, app.id, "shared");
    await connectOAuth(ada, app.id, "personal");
    const listed = await (
      await call("/v1/mailboxes", sam)
    ).json<{ items: { id: string; mine: boolean; visibility: string }[] }>();
    expect(listed.items.map((item) => [item.id, item.mine, item.visibility]).sort()).toEqual(
      [
        [mine, true, "personal"],
        [shared, false, "shared"],
      ].sort(),
    );
  });

  it("CL-EVENT-01 CL-EVENT-02 registers mailbox.connected, credential.connected and credential.removed with strict id-only payloads", () => {
    const mailboxId = "mbx_01JD0000000000000000000001";
    const connected = getEvent("mailbox.connected", 1).schema;
    expect(
      connected.safeParse({
        mailboxId,
        provider: "smtp",
        providerAppId: null,
        visibility: "shared",
      }).success,
    ).toBe(true);
    expect(
      connected.safeParse({
        mailboxId,
        provider: "smtp",
        providerAppId: null,
        visibility: "shared",
        address: "sam@example.com",
      }).success,
    ).toBe(false);
    for (const type of ["credential.connected", "credential.removed"]) {
      const definition = getEvent(type, 1);
      expect(definition.topic).toBe("mail");
      expect(definition.schema.safeParse({ mailboxId, token: "x" }).success).toBe(false);
    }
  });
});
