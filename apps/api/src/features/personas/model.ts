/**
 * What one version of a persona says (AC-F034-1): its name, the offer it is
 * for, and each part with the why note that explains it. Seniority levels
 * come from a fixed list, so finders (T-050) and fit scoring (T-049) can
 * match them; every other list is the person's (or the agent's) own words.
 */
import type {
  PersonaCompanyPart,
  PersonaListPart,
  PersonaResearchPart,
  PersonaSiteSignalPart,
} from "@ce/db";

export const PERSONA_RESOURCE = "persona";

export const SENIORITY_LEVELS = Object.freeze([
  "founder",
  "c_level",
  "vice_president",
  "head",
  "director",
  "manager",
  "individual",
] as const);
export type SeniorityLevel = (typeof SENIORITY_LEVELS)[number];

/** The parts that are a list of values with a why note. */
export const LIST_PARTS = Object.freeze([
  "titles",
  "seniority",
  "signals",
  "keywords",
  "negatives",
  "pains",
  "disqualifiers",
] as const);
export type ListPartKey = (typeof LIST_PARTS)[number];

export type ListPart = Readonly<PersonaListPart>;
export type CompanyPart = Readonly<PersonaCompanyPart>;
export type ResearchPart = Readonly<PersonaResearchPart>;
export type SiteSignalPart = Readonly<PersonaSiteSignalPart>;

/** No site signal rules: what a version saved before them reads as (CR-141). */
export const NO_SITE_SIGNALS: SiteSignalPart = Object.freeze({
  required: [],
  excluded: [],
  boosted: [],
  why: null,
});

/** Nothing a company must have: what a version saved before it reads as (CR-185). */
export const NO_MUST_HAVES: ListPart = Object.freeze({ values: [], why: null });

export interface PersonaContent extends Readonly<Record<ListPartKey, ListPart>> {
  readonly name: string;
  readonly offerId: string | null;
  readonly companies: CompanyPart;
  readonly research: ResearchPart;
  /** Its site signal rules (CR-141); left out, a new version keeps the previous one's. */
  readonly siteSignals?: SiteSignalPart;
  /** What a company must have (CR-185); left out, a new version keeps the previous one's. */
  readonly mustHaves?: ListPart;
  /** Whether people whose job title nobody knows fit too (CR-255); left out, a new version keeps the previous one's. */
  readonly untitled?: boolean;
}
