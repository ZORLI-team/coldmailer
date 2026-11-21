// T-023: until a mail adapter registers its OAuth connector (T-025, T-056) or
// the SMTP and IMAP tester (T-026), this server cannot connect that kind of
// mailbox: it says so and saves nothing untested (AC-F018-1, AC-F018-3).
// The connect options list the usable apps by name, the workspace's first.
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  call,
  member,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  send,
  setAppDisabled,
  smtpBody,
  start,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";

useMailboxesApi({ connectors: false, tester: false });

describe("without mail adapters", () => {
  it("AC-F018-1 AC-F018-3 answers 503 for a provider or SMTP without an adapter, saving nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const app = await providerApp(workspaceId);
    const oauth = await start(as, app.id);
    expect(oauth.response.status).toBe(503);
    expect(await errorOf(oauth.response)).toMatchObject({
      code: "mailbox.provider_unavailable",
      details: { provider: "google" },
    });
    const smtp = await send("POST", "/v1/mailboxes/smtp", as, smtpBody());
    expect(smtp.status).toBe(503);
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
  });

  it("AC-F017-3 lists the usable apps, the workspace's own first and then the instance's, and what is available", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const own = await providerApp(workspaceId, "microsoft", "A workspace app");
    const off = await providerApp(workspaceId, "google", "B disabled app");
    await setAppDisabled(workspaceId, off.id);
    const response = await call("/v1/mailboxes/connect-options", member(workspaceId));
    const options = await response.json<{
      apps: { id: string; name: string; scope: string }[];
      available: Record<string, boolean>;
      smtpPorts: number[];
      imapPorts: number[];
    }>();
    expect(options.apps[0]).toEqual({
      id: own.id,
      name: "A workspace app",
      provider: "microsoft",
      scope: "workspace",
    });
    expect(options.apps.map((each) => each.id)).not.toContain(off.id);
    expect(options.apps.slice(1).every((each) => each.scope === "instance")).toBe(true);
    expect(options.available).toEqual({ google: false, microsoft: false, smtp: false });
    expect(options).toMatchObject({ smtpPorts: [465, 587], imapPorts: [993] });
  });
});
