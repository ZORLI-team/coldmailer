/**
 * The layers of drafting context (docs/REFERENCE.md, Drafting context), in
 * their order: the ten of the plan, then the company's account (CR-124) and
 * the attributes of the company, contact and sender (CR-127). Each layer's facts
 * carry a label the writer cites: `E1` for the company's evidence, `M1` for the thread's messages, `F1` for offer
 * facts and approved answers, `Q1` for the prospect's questions. The checker
 * reads the same labels, so a citation is either in the context or it is
 * not. Memory and evidence come from pages and mail: they are quoted as
 * untrusted data when rendered.
 */
import type { OfferAim } from "@ce/core/offers";
import type { CommitmentValue, DraftReplyMode } from "@ce/db";

export const LAYER_KEYS = Object.freeze([
  "rules",
  "voice",
  "offer",
  "angle",
  "company",
  "contact",
  "thread",
  "triage",
  "memory",
  "scheduling",
  "account",
  "attributes",
] as const);
export type LayerKey = (typeof LAYER_KEYS)[number];

/** Layer 1: who sends, what may be claimed, length, one next step, language. Built by code. */
export interface RulesLayer {
  readonly senderName: string | null;
  readonly senderAddress: string;
  readonly intent: string;
  readonly mode: DraftReplyMode;
  readonly maxWords: number;
  /** The prospect's language (BCP 47), or null to answer in the language they wrote in. */
  readonly language: string | null;
}

/** Layer 2: tone guide, banned phrases and the signature `send` puts below the body. */
export interface VoiceLayer {
  readonly tone: string | null;
  readonly bannedPhrases: readonly string[];
  readonly signature: string | null;
}

export interface OfferFact {
  readonly label: string;
  /** The stored id of the fact or approved answer. */
  readonly id: string;
  readonly kind:
    "one_liner" | "value_prop" | "proof_point" | "in_return" | "not_offered" | "pricing" | "answer";
  readonly text: string;
  /** An approved answer's question. */
  readonly question?: string | undefined;
}

/** Layer 3: what may be said about the product. */
export interface OfferLayer {
  readonly name: string;
  readonly productUrl: string | null;
  /** Whether prices may be named (the offer's pricing policy). */
  readonly pricingPublished: boolean;
  /** What the offer is for (CR-254); left out, it sells. */
  readonly aim?: OfferAim;
  readonly facts: readonly OfferFact[];
}

/** Layer 4: the use case and pain the sequence was written on. */
export interface AngleLayer {
  readonly useCase: string;
  readonly pain: string;
}

export interface EvidenceItem {
  readonly label: string;
  readonly id: string;
  readonly quote: string;
  readonly url: string | null;
  readonly title: string | null;
}

/** Layer 5: the company brief and numbered evidence, best first. */
export interface CompanyLayer {
  readonly name: string;
  readonly brief: string | null;
  readonly evidence: readonly EvidenceItem[];
}

/** Layer 6: who the prospect is. */
export interface ContactLayer {
  readonly name: string | null;
  readonly title: string | null;
  readonly timezone: string | null;
  readonly outcomes: readonly string[];
}

export interface ThreadEntry {
  readonly label: string;
  readonly id: string;
  readonly from: "us" | "them";
  /** ISO 8601. */
  readonly at: string;
  readonly text: string;
  /** A one-line summary, used for older messages when the context is too long. */
  readonly summary: string;
  /** True once only the summary is sent. */
  readonly summarised: boolean;
}

export interface ColleagueThread {
  readonly subject: string;
  readonly at: string;
  readonly summary: string;
  /** Who at the company the thread is with: their name, else their address. */
  readonly with: string | null;
  /** The newest text we sent them, cut to DRAFT_COLLEAGUE_SENT_MAX_CHARACTERS; null once trimmed. */
  readonly lastSent: string | null;
}

/** Layer 7: every message oldest first, and one line per colleague's thread. */
export interface ThreadLayer {
  readonly subject: string;
  readonly messages: readonly ThreadEntry[];
  readonly colleagues: readonly ColleagueThread[];
}

export interface QuestionItem {
  readonly label: string;
  readonly text: string;
}

/** Layer 8: what triage read in the reply. */
export interface TriageLayer {
  readonly intent: string;
  readonly summary: string | null;
  readonly questions: readonly QuestionItem[];
  readonly proposedTimes: readonly string[];
}

export interface MemoryItem {
  readonly id: string;
  readonly text: string;
}

/** Layer 9: saved facts and approved replies by similarity, at most MEMORY_TOP_K. */
export interface MemoryLayer {
  readonly items: readonly MemoryItem[];
}

export interface AccountCommitment {
  /** A1, A2...: what a draft must stay consistent with. */
  readonly label: string;
  readonly id: string;
  readonly kind: string;
  /** What was said, as written. */
  readonly text: string;
  readonly value: CommitmentValue | null;
  /** To whom: their name and title, else their address. */
  readonly to: string | null;
  /** ISO 8601. */
  readonly at: string;
}

/** Layer 11 (CR-124): what was already said to anyone at the company, and who is who there. */
export interface AccountLayer {
  readonly commitments: readonly AccountCommitment[];
  readonly notes: readonly string[];
  readonly relationships: readonly string[];
}

/** One attribute set on a record (CR-127): what it is called, what it means, and its value. */
export interface AttributeItem {
  readonly key: string;
  readonly title: string;
  /** What it means and how a draft should use it, as the workspace wrote it. */
  readonly description: string;
  /** The value as text: yes and no in words. */
  readonly value: string;
}

/** Layer 12 (CR-127): the attributes set on the company, the contact and the sending member. */
export interface AttributesLayer {
  readonly company: readonly AttributeItem[];
  readonly contact: readonly AttributeItem[];
  readonly sender: readonly AttributeItem[];
}

/** Layer 10: where a meeting is booked. */
export interface SchedulingLayer {
  readonly bookingLink: string | null;
}

/** What a task done before the reply found or made (CR-185), such as a demo's link. */
export interface ResultItem {
  readonly label: string;
  readonly id: string;
  readonly text: string;
}

export interface DraftingContext {
  readonly rules: RulesLayer;
  readonly voice: VoiceLayer;
  readonly offer: OfferLayer | null;
  readonly angle: AngleLayer | null;
  readonly company: CompanyLayer | null;
  readonly contact: ContactLayer;
  readonly thread: ThreadLayer;
  readonly triage: TriageLayer;
  readonly memory: MemoryLayer | null;
  readonly scheduling: SchedulingLayer;
  readonly account: AccountLayer | null;
  readonly attributes: AttributesLayer | null;
  /** Results of the tasks an agent's answer waited for; absent when it waited for none. */
  readonly results?: readonly ResultItem[];
  /** The trims applied to fit DRAFT_CONTEXT_MAX_CHARACTERS, in the order they ran. */
  readonly trims: readonly TrimStep[];
}

/** The trims, in the order they run: from the bottom of the layer list up, only where noted. */
export const TRIM_STEPS = Object.freeze(["memory", "thread", "company", "offer"] as const);
export type TrimStep = (typeof TRIM_STEPS)[number];
