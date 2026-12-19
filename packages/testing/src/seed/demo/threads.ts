/**
 * The running example's inbox (design/screens/Main.dc.html): five replies to
 * the first email of the "Agency finance leads" campaign, one per triage
 * intent. Bodies take the sender's first name, so the signature matches the
 * person the demo workspace belongs to.
 */
import type { DemoIntent } from "./types.ts";

export interface ThreadContent {
  contact: string;
  subject: string;
  intent: DemoIntent;
  confidence: number;
  summary: string;
  /**
   * When the first email went out and when the reply came, ISO 8601. A seed
   * moves them all by one amount so the newest lands a day before it runs
   * (`demoDataAt`), so the text names no calendar date.
   */
  sentAt: string;
  repliedAt: string;
  firstEmail: (sender: string) => string;
  reply: (sender: string) => string;
}

export const THREADS: readonly ThreadContent[] = [
  {
    contact: "priya",
    subject: "Chasing 40+ retainer invoices each month",
    intent: "interested",
    confidence: 0.92,
    summary:
      "Interested. Asks whether it works with QuickBooks Online and offers a call next week. The sequence has stopped for everyone at Copperleaf.",
    sentAt: "2026-11-02T09:05:00.000Z",
    repliedAt: "2026-11-05T09:42:00.000Z",
    firstEmail: (sender) =>
      `Hi Priya,\n\nSaw that Copperleaf is hiring an accounts receivable assistant. If chasing retainer invoices is part of that role, InvoiceBot can take it off the list.\n\nWorth a 15-minute look next week?\n\n${sender}`,
    reply: (sender) =>
      `Hi ${sender},\n\nThis is timely. We just posted that role because chasing retainer invoices takes two days of my month. Does InvoiceBot work with QuickBooks Online?\n\nHappy to look at it next week.\n\nPriya`,
  },
  {
    contact: "daniel",
    subject: "Reminders for 120+ retainers",
    intent: "question",
    confidence: 0.88,
    summary: "Asks whether it works with Xero or only QuickBooks.",
    sentAt: "2026-11-02T09:12:00.000Z",
    repliedAt: "2026-11-05T08:15:00.000Z",
    firstEmail: (sender) =>
      `Hi Daniel,\n\nNorthwind runs monthly retainers for more than 120 brands and is hiring a billing coordinator. If payment reminders are part of that role, InvoiceBot can take them off the list.\n\nWorth a 15-minute look next week?\n\n${sender}`,
    reply: () => "Does it work with Xero, or only QuickBooks?\n\nDaniel",
  },
  {
    contact: "lena",
    subject: "Retainer invoices at Lumen Works",
    intent: "referral",
    confidence: 0.9,
    summary: "Refers Arjun Mehta, who runs billing, and copied him in.",
    sentAt: "2026-11-02T09:20:00.000Z",
    repliedAt: "2026-11-04T15:30:00.000Z",
    firstEmail: (sender) =>
      `Hi Lena,\n\nLumen Works bills retainer clients across three continents. If payment reminders still go out by hand, InvoiceBot can take them off the list.\n\nWorth a 15-minute look next week?\n\n${sender}`,
    reply: () => "Not my area. Arjun runs our billing, I have copied him here.\n\nLena",
  },
  {
    contact: "tom",
    subject: "Monthly creative retainers",
    intent: "not_now",
    confidence: 0.86,
    summary: "Budget is locked until January; follow up on January 6.",
    sentAt: "2026-11-02T09:31:00.000Z",
    repliedAt: "2026-11-02T14:10:00.000Z",
    firstEmail: (sender) =>
      `Hi Tom,\n\nHarbor & Pine bills most clients on monthly creative retainers. If chasing those payments takes your time, InvoiceBot can take it off the list.\n\nWorth a 15-minute look next week?\n\n${sender}`,
    reply: () => "Budget is locked until January. Try me again then.\n\nTom",
  },
  {
    contact: "maya",
    subject: "Invoices sent from QuickBooks",
    intent: "out_of_office",
    confidence: 0.97,
    summary: "Out of the office for the next ten days; the sequence resumes when she is back.",
    sentAt: "2026-11-02T09:44:00.000Z",
    repliedAt: "2026-11-02T09:45:00.000Z",
    firstEmail: (sender) =>
      `Hi Maya,\n\nFieldnote sends its invoices from QuickBooks. InvoiceBot reads them there and stops each reminder the moment a client pays.\n\nWorth a 15-minute look next week?\n\n${sender}`,
    reply: () =>
      "I am out of the office for the next ten days with limited access to email.\n\nMaya Chen",
  },
];
