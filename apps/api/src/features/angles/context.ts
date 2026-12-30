/**
 * What the angle writer works from (AC-F040-1): the persona's pains and
 * signals and the offer's facts (the workspace's own words), the company's
 * brief and its stored evidence, best first, and the contact (both read
 * from the company's pages, so quoted as untrusted data when rendered),
 * the first-email template, its data values and the workspace's first-email
 * lint limits, and the attributes set on the company, the contact and the
 * sending member (CR-128). Each fact carries the label a claim cites: `E1` for
 * evidence, `F1` for an offer fact. The checker reads the same labels, so
 * a citation is either in the context or it is not.
 */
import type { OfferAim } from "@ce/core/offers";
import type { LintLimits } from "@ce/core/templates";
import type { AngleTemplate } from "@ce/db";
import type { AttributesLayer } from "../drafting/index.ts";

export interface LabelledText {
  readonly label: string;
  /** The stored id: `<company>/research/<run>/evidence/<rank>`, or the offer fact's id. */
  readonly id: string;
  readonly text: string;
}

export interface AngleEvidence extends LabelledText {
  readonly url: string | null;
  readonly title: string | null;
  /** The site signal it backs (`Takes bookings online`), when it is one (CR-141); its text is page code. */
  readonly signal?: string | null;
  /** The workspace's own signal it backs, by the name a person gave it (CR-180). */
  readonly ownSignal?: string | null;
  /** What the words show and when it happened, for a fact research collected (CR-189). */
  readonly fact?: string | null;
  readonly happenedOn?: string | null;
  /** Whether that is too long ago to count as something that changed lately. */
  readonly old?: boolean;
}

export interface AngleContext {
  readonly persona: {
    readonly name: string;
    readonly pains: readonly string[];
    readonly signals: readonly string[];
  };
  readonly offer: {
    readonly name: string;
    /** What it is for (CR-254); left out, it sells. */
    readonly aim?: OfferAim;
    readonly facts: readonly LabelledText[];
  } | null;
  readonly company: { readonly name: string; readonly brief: string | null };
  readonly contact: { readonly name: string | null; readonly title: string | null };
  readonly evidence: readonly AngleEvidence[];
  /** What the researcher concluded and nobody has seen (CR-189): to think with, never to state. */
  readonly guesses?: readonly string[];
  readonly template: AngleTemplate;
  /** The values of the template's data slots. */
  readonly data: Readonly<Record<string, string | null>>;
  readonly lint: LintLimits;
  /**
   * The attributes set on the company, the contact and the sending member
   * (the member who started the research: the email is written before a
   * mailbox is chosen), as reply drafts read them; null when none is set.
   */
  readonly attributes: AttributesLayer | null;
}

/** Labels from 1, in the order given: `E1`, `E2`... */
export function labelled<Item>(
  prefix: string,
  items: readonly Item[],
): (Item & { readonly label: string })[] {
  return items.map((item, at) => ({ ...item, label: `${prefix}${String(at + 1)}` }));
}
