/**
 * Starting a placement test (CR-252): one email from a mailbox to other
 * connected mailboxes the member may use, so that where it lands can be read
 * there (`check.ts`). It is written like a test email, but its subject has no
 * mark, since a spam filter reads the subject too. All copies go in one
 * email, which takes one of the mailbox's sends for the day. It can only go
 * to mailboxes connected here: the request names mailboxes, never addresses.
 */
import {
  PLACEMENT_CHECK_MINUTES,
  PLACEMENT_MAILBOXES_MAX,
  PLACEMENT_TESTS_KEPT,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { and, eq, notInArray, placementTests, type StoredPlacementCopy } from "@ce/db";
import { domainOfAddress } from "../../domains/model.ts";
import { listVisible, type MailboxView } from "../../mailboxes/list.ts";
import type { SendContext } from "../../send/index.ts";
import { mailboxFor, type Member } from "../access.ts";
import { MAILBOX_TOOL_ERRORS } from "../errors.ts";
import { sendOneEmail } from "../one-email.ts";
import { contentOf, type TestContentInput } from "../test-content.ts";
import { latestTests, scheduleCheck, type PlacementTestRow } from "./store.ts";

export interface PlacementInput extends TestContentInput {
  readonly mailboxId: Id<"mbx">;
  /** The mailboxes to write to; left out, those that say most. */
  readonly to?: readonly string[] | undefined;
}

const canBeRead = ({ status }: MailboxView) => status === "connected" || status === "degraded";

/** The mailboxes the test goes to: those named, else the ones on other domains first. */
function recipientsOf(
  mailboxes: readonly MailboxView[],
  from: { readonly id: string; readonly domain: string },
  named: readonly string[] | undefined,
): MailboxView[] {
  const usable = mailboxes.filter((mailbox) => mailbox.id !== from.id && canBeRead(mailbox));
  if (named !== undefined) {
    const chosen = usable.filter((mailbox) => named.includes(mailbox.id));
    if (chosen.length !== new Set(named).size)
      throw new AppError(MAILBOX_TOOL_ERRORS.notPlacementMailbox, {
        details: { mailboxIds: named.filter((id) => !chosen.some((each) => each.id === id)) },
      });
    return chosen;
  }
  if (usable.length === 0) throw new AppError(MAILBOX_TOOL_ERRORS.noPlacementMailbox);
  const own = (mailbox: MailboxView) => Number(domainOfAddress(mailbox.address) === from.domain);
  return usable.sort((a, b) => own(a) - own(b)).slice(0, PLACEMENT_MAILBOXES_MAX);
}

export async function startPlacementTest(
  context: SendContext,
  member: Member,
  input: PlacementInput,
  correlationId: Id<"cor">,
): Promise<PlacementTestRow> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { mailboxId } = input;
  const { row } = await mailboxFor(db, member, mailboxId);
  const domain = domainOfAddress(row.address);
  const to = recipientsOf(await listVisible(context, member), { id: mailboxId, domain }, input.to);
  const content = await contentOf(context, member, input, row.address);
  const sent = await sendOneEmail(
    context,
    member,
    { mailboxId, to: to.map((mailbox) => mailbox.address), content, subjectPrefix: "" },
    correlationId,
  );
  const now = runtime.now();
  const copies = to.map(({ id, address }): StoredPlacementCopy => ({
    mailboxId: id,
    address,
    sameDomain: domainOfAddress(address) === domain,
    result: "waiting",
    resultAt: null,
  }));
  const id = runtime.newId("plt");
  const workspace = db.forWorkspace(member.workspaceId);
  const kept = (await latestTests(db, member.workspaceId, mailboxId))
    .slice(0, PLACEMENT_TESTS_KEPT - 1)
    .map((test) => test.id);
  const [stored] = await db.batch([
    workspace.insert(placementTests, {
      id,
      mailboxId,
      rfcMessageId: sent.rfcMessageId,
      subject: sent.subject,
      startedBy: member.userId,
      sentAt: now,
      copies,
    }),
    workspace.delete(
      placementTests,
      and(eq(placementTests.mailboxId, mailboxId), notInArray(placementTests.id, [...kept, id])),
    ),
    scheduleCheck(db, member.workspaceId, id, now + PLACEMENT_CHECK_MINUTES * MS_PER_MINUTE),
  ]);
  logger.info("placement test sent", { mailboxId, testId: id, copies: copies.length });
  const [test] = stored;
  if (test === undefined) throw new Error("the placement test was not stored");
  return test;
}
