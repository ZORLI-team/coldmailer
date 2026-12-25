/**
 * The offers' Workers test harness, on the mailboxes harness's (guards and
 * caller, which record the permissions checked and refuse on request, its
 * fake clock and provisioned workspaces), with an offer's content as the
 * editor sends it. Fake values only.
 */
export {
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi as useOffers,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const PRODUCT_URL = "https://invoicebot.example/";

export const CONTENT = {
  name: "InvoiceBot",
  oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
  productUrl: PRODUCT_URL,
  valueProps: [
    "Sends each reminder on the schedule you set",
    "Stops reminders the moment a client pays",
  ],
  proofPoints: ["[Your proof point]"],
  pricing: { text: "Pricing is shared on a call.", published: false },
};
