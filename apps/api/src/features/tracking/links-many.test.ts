// CR-139: an email with more links than one D1 statement can store is
// tracked whole: its links are stored by as many inserts as they need.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  enrolment,
  linksOf,
  sendContext,
  trackedWorkspace,
  useTracking,
} from "./fixtures/tracking.ts";
import { trackOutgoing } from "./outgoing.ts";

useTracking();

const LINKS = 30;

describe("an email with many links", () => {
  it("CR-139 stores every link, past one statement's bound values", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ clicks: true });
    const address = "priya@northwind.example";
    const { enrollmentId } = await enrolment(workspaceId, mailbox.mailboxId, { address });
    const urls = Array.from(
      { length: LINKS },
      (_, at) => `https://brightside.example/page-${String(at)}`,
    );
    const messageId = newId("msg");
    const tracked = await trackOutgoing(
      sendContext(),
      {
        workspaceId,
        messageId,
        purpose: "cold",
        idempotencyKey: `${enrollmentId}:1`,
        recipient: address,
      },
      {
        messageId: "<m@outreach.example>",
        from: { address: mailbox.address, name: null },
        to: [{ address, name: null }],
        cc: [],
        subject: "Hi",
        text: urls.join("\n"),
        html: null,
        headers: {},
        inReplyTo: null,
        references: [],
        providerThreadId: null,
      },
    );
    expect(tracked.text).toContain(`https://${host.hostname}/c/`);
    expect((await linksOf(workspaceId, messageId)).map((link) => link.url)).toEqual(urls);
  });
});
