/**
 * The running example's offer and persona, as design/screens/Persona.dc.html
 * and Sequence.dc.html show them: InvoiceBot, sold to agency finance leads.
 */
import type { DemoOffer, DemoPersona } from "./types.ts";

export type OfferContent = Omit<DemoOffer, "id">;
export type PersonaContent = Omit<DemoPersona, "id" | "offerId">;

export const OFFER: OfferContent = {
  name: "InvoiceBot",
  summary: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
  productUrl: "https://invoicebot.example",
  proofPoint: "[Your proof point, from the offer]",
};

export const PERSONA: PersonaContent = {
  name: "Agency finance lead",
  version: 3,
  titles: ["Head of Finance", "Finance Manager", "Operations Director", "Founder"],
  titlesWhy: "In agencies this size, billing sits with finance or operations, or the founder.",
  companies: {
    text: "Marketing agencies, design studios, IT services. 20 to 200 staff. US, UK and India.",
    why: "Monthly retainers mean many small invoices and no collections team.",
  },
  buyingSignals: {
    text: "Hiring for accounts receivable, billing or collections. Uses QuickBooks, Xero or Zoho Books.",
    why: "A billing hire means reminders are manual today.",
  },
  skipWhen: {
    text: "Fewer than 10 staff. Already uses a payment-reminder tool.",
    why: "You asked to skip small teams.",
  },
};
