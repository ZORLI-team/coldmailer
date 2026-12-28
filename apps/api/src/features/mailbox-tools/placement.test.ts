// CR-252: a placement test goes only to mailboxes connected here, and says
// where each copy landed: against the fake mail host and the fake Gmail,
// with the job of the every-minute Cron Trigger run by hand.
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import { eq, mailboxes, placementChecks, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  gmail,
  gmailMailbox,
  messageRows,
  provisionedWorkspace,
  sendContext,
  sendEvents,
  servers,
  smtpMailbox,
  useSend,
  type TestMailbox,
} from "../send/fixtures/send.ts";
import { checkPlacementTests } from "./placement/check.ts";
import { placementTestsOf } from "./placement/list.ts";
import { startPlacementTest, type PlacementInput } from "./placement/start.ts";

useSend();

const as = (workspaceId: Id<"ws">, userId = "usr_owner") => ({ workspaceId, userId });

function start(from: TestMailbox, input: Partial<PlacementInput> = {}) {
  return startPlacementTest(
    sendContext(),
    as(from.workspaceId),
    { mailboxId: from.mailboxId, ...input },
    newId("cor"),
  );
}

const runJob = () =>
  checkPlacementTests(
    sendContext().runtime,
    createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  );

const results = async (from: TestMailbox, userId?: string) =>
  (await placementTestsOf(sendContext(), as(from.workspaceId, userId), from.mailboxId)).map(
    (test) => ({
      finished: test.finished,
      copies: Object.fromEntries(test.copies.map((copy) => [copy.address, copy.result])),
    }),
  );

const sentBy = (from: TestMailbox) => servers.submissions(from.address);

describe("a placement test", () => {
  it("CR-252 sends one unmarked email to the other mailboxes, then says where each copy is", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const from = await smtpMailbox(workspaceId);
    const imap = await smtpMailbox(workspaceId);
    const google = await gmailMailbox(workspaceId);
    const test = await start(from);
    expect(sentBy(from)).toHaveLength(1);
    const [mail] = sentBy(from);
    expect([...(mail?.recipients ?? [])].sort()).toEqual([imap.address, google.address].sort());
    expect(test.subject).not.toContain("[Test]");
    expect(mail?.raw).toContain(test.rfcMessageId);
    // Not outreach: no message, no event.
    expect(await messageRows(workspaceId)).toEqual([]);
    expect(await sendEvents(workspaceId)).toEqual([]);

    expect(await runJob()).toBe(0);
    await servers.deliver(imap.address, mail?.raw ?? "", "Junk");
    clock.advance(2 * MS_PER_MINUTE);
    await runJob();
    expect(await results(from)).toEqual([
      { finished: false, copies: { [imap.address]: "spam", [google.address]: "waiting" } },
    ]);
    await gmail.deliver(google.address, mail?.raw ?? "", ["INBOX", "CATEGORY_PROMOTIONS"]);
    clock.advance(2 * MS_PER_MINUTE);
    await runJob();
    expect(await results(from)).toEqual([
      { finished: true, copies: { [imap.address]: "spam", [google.address]: "tab" } },
    ]);
    const { db } = sendContext().runtime;
    expect(
      await db
        .forInstance()
        .select(placementChecks, { where: eq(placementChecks.testId, test.id) }),
    ).toEqual([]);
  });

  it("CR-252 gives up after PLACEMENT_WAIT_MINUTES: not found, or a mailbox it could not read", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const from = await smtpMailbox(workspaceId);
    // The fake mail host does not reach the fake Gmail, so this copy never arrives.
    const silent = await gmailMailbox(workspaceId);
    const gone = await smtpMailbox(workspaceId);
    await start(from);
    const { db } = sendContext().runtime;
    await db.batch([
      db
        .forWorkspace(workspaceId)
        .update(mailboxes, { removedAt: clock.now() }, eq(mailboxes.id, gone.mailboxId)),
    ]);
    clock.advance(30 * MS_PER_MINUTE);
    await runJob();
    expect(await results(from)).toEqual([
      { finished: true, copies: { [silent.address]: "missing", [gone.address]: "unread" } },
    ]);
  });

  it("CR-252 goes nowhere but to other mailboxes the person may use", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const from = await smtpMailbox(workspaceId);
    await expect(start(from)).rejects.toMatchObject({ code: "placement.no_mailbox" });
    const private_ = await smtpMailbox(workspaceId);
    const { db } = sendContext().runtime;
    const elsewhere = await smtpMailbox((await provisionedWorkspace()).workspaceId);
    for (const to of [[from.mailboxId], [elsewhere.mailboxId]])
      await expect(start(from, { to })).rejects.toMatchObject({
        code: "placement.mailbox_not_usable",
      });
    // A teammate's private mailbox takes no copy, and its owner's results stay theirs.
    await db.batch([
      db
        .forWorkspace(workspaceId)
        .update(
          resourceScopes,
          { scope: "personal" },
          eq(resourceScopes.resourceId, private_.mailboxId),
        ),
    ]);
    await expect(
      startPlacementTest(
        sendContext(),
        as(workspaceId, "usr_teammate"),
        { mailboxId: from.mailboxId },
        newId("cor"),
      ),
    ).rejects.toMatchObject({ code: "placement.no_mailbox" });
    expect(sentBy(from)).toEqual([]);
    await start(from);
    expect(await results(from)).toHaveLength(1);
    expect(await results(from, "usr_teammate")).toEqual([]);
  });

  it("CR-252 takes one of the mailbox's sends, and prefers other domains", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const from = await smtpMailbox(workspaceId);
    const other = await smtpMailbox(workspaceId);
    const test = await start(from);
    expect(test.copies).toMatchObject([{ address: other.address, sameDomain: false }]);
    await expect(start(from)).rejects.toMatchObject({ code: "test_email.wait" });
    expect(sentBy(from)).toHaveLength(1);
  });
});
