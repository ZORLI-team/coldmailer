/**
 * The shapes of the demo workspace's running example (T-071). They describe
 * the example, not the product's tables: each feature task that adds a
 * table for one of them (offers T-043, personas T-044, companies and
 * contacts T-047, threads T-031) adds a writer that maps these to its rows.
 */
import type { Id } from "@ce/core/ids";

/** Someone who sends or receives mail in the example. */
export interface DemoPerson {
  name: string;
  email: string;
}

export interface DemoOffer {
  id: Id<"ofr">;
  name: string;
  /** What the product does, in the words the persona agent read on its site. */
  summary: string;
  productUrl: string;
  /** Shown as a placeholder in drafts until the user writes one. */
  proofPoint: string;
}

/** One part of a persona with the reason the agent gave for it. */
export interface DemoPersonaPart {
  text: string;
  why: string;
}

export interface DemoPersona {
  id: Id<"prs">;
  offerId: Id<"ofr">;
  name: string;
  version: number;
  titles: readonly string[];
  titlesWhy: string;
  companies: DemoPersonaPart;
  buyingSignals: DemoPersonaPart;
  skipWhen: DemoPersonaPart;
}

/** A quote saved from a company's own page. */
export interface DemoEvidence {
  quote: string;
  pageTitle: string;
  url: string;
  savedAt: string;
}

export interface DemoCompany {
  id: Id<"co">;
  name: string;
  domain: string;
  teamSize: string;
  /** Fit score out of 100. */
  fit: number;
  summary: string;
  evidence: readonly DemoEvidence[];
}

export type DemoContactStatus =
  "not_contacted" | "awaiting_review" | "contacted" | "replied" | "paused";

export interface DemoContact {
  id: Id<"ct">;
  companyId: Id<"co">;
  name: string;
  title: string;
  email: string;
  status: DemoContactStatus;
}

/** The triage label a reply gets (docs/REFERENCE.md, triage). */
export type DemoIntent = "interested" | "question" | "referral" | "not_now" | "out_of_office";

export interface DemoMessage {
  id: Id<"msg">;
  direction: "outbound" | "inbound";
  from: DemoPerson;
  to: DemoPerson;
  sentAt: string;
  body: string;
}

export interface DemoThread {
  id: Id<"thr">;
  companyId: Id<"co">;
  contactId: Id<"ct">;
  subject: string;
  intent: DemoIntent;
  /** Triage confidence, 0 to 1. */
  confidence: number;
  summary: string;
  messages: readonly DemoMessage[];
}

/** The whole running example for one workspace. */
export interface DemoData {
  sender: DemoPerson;
  offer: DemoOffer;
  persona: DemoPersona;
  companies: readonly DemoCompany[];
  contacts: readonly DemoContact[];
  threads: readonly DemoThread[];
}
