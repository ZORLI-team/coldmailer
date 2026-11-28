/**
 * The demo's account memory (CR-124) for Copperleaf Digital, the running
 * example's first agency: the price quoted to Priya and a promise, a note
 * the team keeps, and who is who there (Priya introduced James, the
 * Managing Director, and reports to him, and named Sofia, who is not a
 * contact yet: CR-130). Recorded by the workspace's
 * owner, so every member sees them. Beside them, the demo's attributes
 * (CR-127, `attributes-rows.ts`). Rewritten on every seed.
 */
import { createIdFactory } from "@ce/core/ids";
import {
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
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const accountsWriter: DemoWriter = {
  name: "accounts",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data } = context;
    const company = data.companies.find((each) => each.domain === "copperleafdigital.example");
    const people = data.contacts.filter((each) => each.companyId === company?.id);
    const priya = people.find((each) => each.name === "Priya Raman");
    const james = people.find((each) => each.name === "James Holt");
    if (company === undefined || priya === undefined || james === undefined) return 0;
    const workspace = db.forWorkspace(workspaceId);
    const ids = createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(7) });
    const [price, promise, note] = [ids("cmt"), ids("cmt"), ids("acn")];
    const owner = target.ownerId;
    const said = DEMO_EPOCH - 2 * MS_PER_DAY;
    const commitment = { companyId: company.id, threadId: null, messageId: null, mailboxId: null };
    const told = { contactId: priya.id, toAddress: priya.email.toLowerCase(), saidAt: said };
    const queries = [
      workspace.delete(accountCommitments, eq(accountCommitments.companyId, company.id)),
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
      workspace.insert(accountNotes, {
        id: note,
        companyId: company.id,
        text: "Priya runs finance day to day; James signs anything over £5,000.",
        version: 1,
        changedBy: owner,
      }),
      workspace.insert(accountNoteVersions, {
        noteId: note,
        version: 1,
        text: "Priya runs finance day to day; James signs anything over £5,000.",
        changedBy: owner,
      }),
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
    for (const query of [...queries, ...attributes.queries]) context.uow.add(query);
    // Two commitments, a note and its first version, two relationships and a
    // name no contact has yet; then the attributes.
    return 7 + attributes.rows;
  },
};
