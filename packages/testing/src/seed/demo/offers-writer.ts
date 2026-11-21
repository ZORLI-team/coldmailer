/**
 * The demo's offer (T-043): InvoiceBot, as the persona and the sequence
 * sell it, at version 2 (version 1 is kept, as an edit keeps it), with the
 * approved answer to the question Priya asked in the demo inbox. Facts the
 * example does not give are bracketed placeholders (design/system README:
 * never invent numbers or customers). Its ownership row is the ownership
 * writer's. Rewritten on every seed.
 */
import { approvedAnswers, eq, offerVersions, offers } from "@ce/db";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

const PRICING = "Pricing is shared on a call: [YOUR PRICE].";

/** What the offer's two versions say, beyond the example's name, summary and site. */
export const DEMO_OFFER_VERSIONS = [
  { valueProps: ["Sends payment reminders on the schedule you set"] },
  {
    valueProps: [
      "Sends payment reminders on the schedule you set",
      "Stops each reminder the moment a client pays",
      "Works with QuickBooks Online",
    ],
  },
] as const;

export const DEMO_APPROVED_ANSWER = {
  question: "Does InvoiceBot work with QuickBooks Online?",
  answer:
    "Yes. InvoiceBot reads your invoices in QuickBooks Online and stops each reminder the moment a client pays.",
};

export const offersWriter: DemoWriter = {
  name: "offers",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const { id } = data.offer;
    const owner = target.ownerId;
    const queries = [
      workspace.delete(approvedAnswers, eq(approvedAnswers.offerId, id)),
      workspace.delete(offerVersions, eq(offerVersions.offerId, id)),
      workspace.delete(offers, eq(offers.id, id)),
      workspace.insert(offers, {
        id,
        name: data.offer.name,
        version: DEMO_OFFER_VERSIONS.length,
        answersAdded: 1,
        createdBy: owner,
        updatedBy: owner,
      }),
      workspace.insert(
        offerVersions,
        DEMO_OFFER_VERSIONS.map((version, at) => ({
          offerId: id,
          version: at + 1,
          name: data.offer.name,
          oneLiner: data.offer.summary,
          productUrl: data.offer.productUrl,
          valueProps: [...version.valueProps],
          proofPoints: [data.offer.proofPoint],
          pricingText: PRICING,
          pricingPublished: false,
          savedBy: owner,
        })),
      ),
      workspace.insert(approvedAnswers, {
        offerId: id,
        number: 1,
        ...DEMO_APPROVED_ANSWER,
        draftId: null,
        savedBy: owner,
        removedAt: null,
        removedBy: null,
      }),
    ];
    for (const query of queries) context.uow.add(query);
    // The offer, its two versions and its approved answer.
    return 1 + DEMO_OFFER_VERSIONS.length + 1;
  },
};
