// T-025: Gmail's push endpoint (AC-F019-2). A push Pub/Sub signed for this
// endpoint wakes the named mailbox's sync (the event mail.notification_received),
// and anything unsigned, forged, meant for another endpoint or replayed wakes
// nothing (CL-SEC-03). Against local D1 and KV, the fake Google from
// @ce/testing and the mailboxes harness's scripted OAuth connect.
import { createFakeGmail } from "@ce/testing";
import { describe, expect, it } from "vitest";
import {
  connectOAuth,
  logs,
  member,
  providerApp,
  provisionedWorkspace,
  provider,
  rowsOf,
  useMailboxesApi,
} from "../../../../features/mailboxes/fixtures/mailboxes-api.ts";
import { errorOf } from "../../../fixtures/http.ts";
import {
  clockNow,
  deliver,
  endpointOf,
  google,
  pushFor,
  turnPushOn,
  useGmailPush,
} from "./fixtures/gmail-push-api.ts";

useMailboxesApi();
useGmailPush();

/** A workspace with a Google mailbox connected through an app with push on. */
async function pushingMailbox(scope: "workspace" | "instance" = "workspace") {
  const { workspaceId, archive } = await provisionedWorkspace();
  const account = scope === "instance" ? null : workspaceId;
  const app = await providerApp(account, "google");
  await turnPushOn(account, app.id);
  const mailboxId = await connectOAuth(member(workspaceId), app.id, "shared");
  return { workspaceId, account, app, mailboxId, address: provider.address, archive };
}

async function wakes(workspaceId: Parameters<typeof rowsOf>[0]) {
  return (await rowsOf(workspaceId)).events.filter(
    (event) => event.type === "mail.notification_received",
  );
}

async function outcomeOf(response: Response) {
  expect(response.status).toBe(200);
  return (await response.json<{ outcome: string }>()).outcome;
}

describe("POST /v1/webhooks/gmail/{account}/{providerAppId}", () => {
  it("AC-F019-2 a verified push wakes the mailbox's sync with mail.notification_received", async () => {
    const { workspaceId, account, app, mailboxId, address } = await pushingMailbox();
    const response = await deliver(await pushFor(address, account, app.id));
    expect(await outcomeOf(response)).toBe("woken");
    const [event, ...rest] = await wakes(workspaceId);
    expect(rest).toEqual([]);
    expect(event).toMatchObject({
      subject: `mailbox:${mailboxId}`,
      actor: "gmail_push",
      payload: { mailboxId, provider: "google", source: "push" },
    });
    expect(JSON.stringify(event)).not.toContain(address);
  });

  it("AC-F019-2 an instance app's push finds the mailbox in its workspace", async () => {
    const { workspaceId, app, mailboxId, address } = await pushingMailbox("instance");
    expect(await outcomeOf(await deliver(await pushFor(address, null, app.id)))).toBe("woken");
    expect((await wakes(workspaceId)).map((event) => event.subject)).toEqual([
      `mailbox:${mailboxId}`,
    ]);
  });

  it("AC-F019-2 CL-SEC-03 refuses an unsigned or forged push before reading it, and logs it", async () => {
    const { workspaceId, account, app, address } = await pushingMailbox();
    const signed = await pushFor(address, account, app.id);
    const unsigned = new Request(signed.url, { method: "POST", body: "not even json" });
    const refused = await deliver(unsigned);
    expect(refused.status).toBe(401);
    expect((await errorOf(refused)).code).toBe("gmail.push_unverified");

    const stranger = createFakeGmail({ clock: { now: clockNow } });
    stranger.addAccount({ address });
    const forged = await stranger.pushNotification({
      address,
      endpoint: endpointOf(account, app.id),
    });
    expect((await deliver(forged)).status).toBe(401);
    const elsewhere = await pushFor(address, account, app.id, {
      audience: "https://api.example.com/v1/webhooks/gmail/instance/app_01JD0000000000000000000001",
    });
    expect((await deliver(elsewhere)).status).toBe(401);
    expect(await wakes(workspaceId)).toEqual([]);
    const refusals = logs.filter((log) => log.line["msg"] === "gmail push refused");
    expect(refusals.map((log) => log.line["reason"])).toEqual(
      expect.arrayContaining(["missing", "unknown_key", "audience"]),
    );
  });

  it("CR-123 SEC-6 refuses a push signed by a service account of another project", async () => {
    const { workspaceId, account, app, address } = await pushingMailbox();
    const outsider = await pushFor(address, account, app.id, {
      serviceAccount: "push@someone-else.iam.gserviceaccount.com",
    });
    const refused = await deliver(outsider);
    expect(refused.status).toBe(401);
    expect(await errorOf(refused)).toMatchObject({
      code: "gmail.push_unverified",
      details: { reason: "project" },
    });
    expect(await wakes(workspaceId)).toEqual([]);
  });

  it("CL-SEC-03 a push received before wakes nothing more", async () => {
    const { workspaceId, account, app, address } = await pushingMailbox();
    const push = await pushFor(address, account, app.id);
    expect(await outcomeOf(await deliver(push.clone()))).toBe("woken");
    expect(await outcomeOf(await deliver(push))).toBe("replayed");
    expect(await wakes(workspaceId)).toHaveLength(1);
  });

  it("AC-F019-2 acknowledges a push for an address it does not serve, or a mailbox that may not sync", async () => {
    const { workspaceId, account, app, address, archive } = await pushingMailbox();
    const unknown = await pushFor("someone.else@trybrightside.example", account, app.id);
    expect(await outcomeOf(await deliver(unknown))).toBe("ignored");
    await archive();
    expect(await outcomeOf(await deliver(await pushFor(address, account, app.id)))).toBe("ignored");
    expect(await wakes(workspaceId)).toEqual([]);
  });

  it("AC-F019-2 answers 404 for an app without push, and 400 for a signed body that names no mailbox", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const polling = await providerApp(workspaceId, "google");
    const address = "sam@trybrightside.example";
    const off = await deliver(await pushFor(address, workspaceId, polling.id));
    expect(off.status).toBe(404);
    // The app and its signer are checked before the body is read (CR-123, SEC-6).
    await turnPushOn(workspaceId, polling.id);
    const signed = await pushFor(address, workspaceId, polling.id);
    const empty = new Request(signed.url, {
      method: "POST",
      headers: signed.headers,
      body: JSON.stringify({ message: { data: "e30", messageId: "1" }, subscription: "s" }),
    });
    const bad = await deliver(empty);
    expect(bad.status).toBe(400);
    expect(google.requests.every((request) => request.secure)).toBe(true);
  });
});
