/**
 * The demo's account memory (CR-124) for Copperleaf Digital, the running
 * example's first agency: the price quoted to Priya and a promise, a note
 * the team keeps, and who is who there (Priya introduced James, the
 * Managing Director, and reports to him, and named Sofia, who is not a
 * contact yet: CR-130). Recorded by the workspace's
 * owner, so every member sees them. Beside them, the demo's attributes
 * (CR-127, `attributes-rows.ts`). CR-131: a commitment the AI suggested
 * from the first email to Priya, waiting for someone to keep it, one the
 * owner dismissed, and the note's second version, so the timeline has a
 * history. CR-133: the account history (`history-rows.ts`), a currency
 * changed and a promise removed. Rewritten on every seed.
 */
import { createIdFactory } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  accountIntroductions,
  accountNotes,
  accountNoteVersions,
  accountRelationships,
  eq,
  inArray,
} from "@ce/db";
import { attributeRows } from "./attributes-rows.ts";
import { DEMO_EPOCH } from "./build.ts";
import { historyRows } from "./history-rows.ts";
import { demoMailboxId } from "./writers.ts";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

export const accountsWriter: DemoWriter = {
  name: "accounts",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data } = context;
    const company = data.companies.find((each) => each.domain === "copperleafdigital.example");
    const people = data.contacts.filter((each) => each.companyId === company?.id);
    const priya = people.find((each) => each.name === "Priya Raman");
    const james = people.find((each) => each.name === "James Holt");
    const thread = data.threads.find((each) => each.contactId === priya?.id);
    const first = thread?.messages.find((each) => each.direction === "outbound");
    if (company === undefined || priya === undefined || james === undefined) return 0;
    const workspace = db.forWorkspace(workspaceId);
    const ids = createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(7) });
    const [price, promise, note] = [ids("cmt"), ids("cmt"), ids("acn")];
    const owner = target.ownerId;
    const said = DEMO_EPOCH - 2 * MS_PER_DAY;
    const commitment = { companyId: company.id, threadId: null, messageId: null, mailboxId: null };
    const told = { contactId: priya.id, toAddress: priya.email.toLowerCase(), saidAt: said };
    const suggested = (id: string, row: { kind: "discount" | "promise"; text: string }) => ({
      id,
      companyId: company.id,
      ...row,
      value: null,
      ...told,
      saidAt: first === undefined ? said : Date.parse(first.sentAt),
      threadId: thread?.id ?? null,
      messageId: first?.id ?? id,
      mailboxId: demoMailboxId(),
      origin: "agent" as const,
      promptVersion: "accounts.commitments.suggest.v1",
      commitmentId: null,
      dedupeKey: `${first?.id ?? id}:${row.kind}`,
    });
    const [waiting, dismissed] = [ids("cms"), ids("cms")];
    const noteText = "Priya runs finance day to day; James signs anything over £5,000.";
    const queries = [
      workspace.delete(accountCommitments, eq(accountCommitments.companyId, company.id)),
      workspace.delete(
        accountCommitmentSuggestions,
        eq(accountCommitmentSuggestions.companyId, company.id),
      ),
      workspace.delete(accountRelationships, eq(accountRelationships.companyId, company.id)),
      workspace.delete(accountIntroductions, eq(accountIntroductions.companyId, company.id)),
      workspace.delete(
        accountNoteVersions,
        inArray(
          accountNoteVersions.noteId,
          workspace.values(accountNotes, accountNotes.id, eq(accountNotes.companyId, company.id)),
        ),
      ),
      workspace.delete(accountNotes, eq(accountNotes.companyId, company.id)),
      workspace.insert(accountCommitments, [
        {
          id: price,
          ...commitment,
          ...told,
          kind: "price",
          text: "The Growth plan is $49 per user per month, billed monthly.",
          value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
          source: "manual",
          changedBy: owner,
          dedupeKey: price,
        },
        {
          id: promise,
          ...commitment,
          ...told,
          kind: "promise",
          text: "We will set up the reminders with your team in the first week.",
          value: null,
          source: "manual",
          changedBy: owner,
          dedupeKey: promise,
        },
      ]),
      workspace.insert(accountCommitmentSuggestions, [
        {
          ...suggested(waiting, {
            kind: "discount",
            text: "Agencies on a retainer plan keep the usual partner discount for the first year.",
          }),
          status: "suggested",
          decidedBy: null,
          decidedAt: null,
        },
        {
          ...suggested(dismissed, {
            kind: "promise",
            text: "InvoiceBot can take it off the list.",
          }),
          status: "dismissed",
          decidedBy: owner,
          decidedAt: (first === undefined ? said : Date.parse(first.sentAt)) + MS_PER_DAY,
        },
      ]),
      workspace.insert(accountNotes, {
        id: note,
        companyId: company.id,
        text: `${noteText} James wants a case study first.`,
        version: 2,
        changedBy: owner,
      }),
      workspace.insert(accountNoteVersions, [
        { noteId: note, version: 1, text: noteText, changedBy: owner },
        {
          noteId: note,
          version: 2,
          text: `${noteText} James wants a case study first.`,
          changedBy: owner,
        },
      ]),
      workspace.insert(accountRelationships, [
        {
          id: ids("rel"),
          companyId: company.id,
          kind: "introduced_by",
          contactId: james.id,
          relatedContactId: priya.id,
          threadId: null,
          mailboxId: null,
          source: "manual",
          changedBy: owner,
        },
        {
          id: ids("rel"),
          companyId: company.id,
          kind: "reports_to",
          contactId: priya.id,
          relatedContactId: james.id,
          threadId: null,
          mailboxId: null,
          source: "manual",
          changedBy: owner,
        },
      ]),
      workspace.insert(accountIntroductions, {
        companyId: company.id,
        name: "Sofia",
        nameKey: "sofia",
        introducedBy: priya.id,
        threadId: null,
        messageId: null,
        mailboxId: null,
      }),
    ];
    const attributes = attributeRows(workspace, ids, {
      companyId: company.id,
      contactId: priya.id,
      ownerId: owner,
      setAt: said,
    });
    const history = historyRows(workspace, {
      companyId: company.id,
      contactId: priya.id,
      contactAddress: priya.email.toLowerCase(),
      ownerId: owner,
      currencyId: attributes.currencyId,
      setAt: said,
    });
    for (const query of [...queries, ...attributes.queries, ...history.queries])
      context.uow.add(query);
    // Two commitments, two suggestions, a note and its two versions, two
    // relationships and a name no contact has yet, then the attributes and the history.
    return 10 + attributes.rows + history.rows;
  },
};
