/**
 * A persona being edited: its parts as the form holds them (numbers as the
 * text typed), the checks the API makes before saving (said here first, in
 * words), and the body the API takes. Empty lines and blank why notes are
 * left out when saving.
 */
import {
  FIT_THRESHOLD_DEFAULT,
  PERSONA_LIST_ITEMS_MAX,
  RESEARCH_MAX_PAGES,
} from "@ce/core/constants";
import type { PersonasWord } from "./messages.ts";
import type { Persona, PersonaInput, SeniorityLevel } from "../queries.ts";

/** The parts that are lines of text with a why note, in the order the editor shows them. */
export const LINE_PARTS = [
  "titles",
  "mustHaves",
  "disqualifiers",
  "signals",
  "pains",
  "keywords",
  "negatives",
] as const;
export type LinePart = (typeof LINE_PARTS)[number];

/** Every seniority level, in the order the editor offers them, with its words. */
export const SENIORITY: Readonly<Record<SeniorityLevel, PersonasWord>> = {
  founder: "personas.seniority.founder",
  c_level: "personas.seniority.c_level",
  vice_president: "personas.seniority.vice_president",
  head: "personas.seniority.head",
  director: "personas.seniority.director",
  manager: "personas.seniority.manager",
  individual: "personas.seniority.individual",
};
export const SENIORITY_ORDER = Object.keys(SENIORITY) as SeniorityLevel[];

export interface Lines {
  readonly values: readonly string[];
  readonly why: string;
}

export interface PersonaDraft extends Readonly<Record<Exclude<LinePart, "mustHaves">, Lines>> {
  /** What a company must have (CR-185). Left out like `siteSignals`, saving keeps the saved version's. */
  readonly mustHaves?: Lines;
  /** Whether people without a job title are found too (CR-255). Left out, saving keeps the saved version's. */
  readonly untitled?: boolean;
  readonly name: string;
  /** An `ofr_` id, or "" for none. */
  readonly offerId: string;
  readonly seniority: { readonly values: readonly SeniorityLevel[]; readonly why: string };
  readonly companies: {
    readonly industries: readonly string[];
    readonly employeesMin: string;
    readonly employeesMax: string;
    readonly locations: readonly string[];
    readonly why: string;
  };
  readonly research: {
    readonly pages: readonly string[];
    readonly maxPages: string;
    /** Kept as it was saved: the rules decide the fit, so it has no field (CR-222). */
    readonly fitThreshold: number;
    readonly why: string;
  };
  /**
   * How fit scoring uses site signals (CR-141). Left out (an agent's draft
   * holds none), saving keeps the saved version's.
   */
  readonly siteSignals?: SiteSignalsDraft;
}

/** How a persona uses one site signal (CR-141). */
export type SignalUse = "off" | "required" | "excluded" | "boosted";

/** The signals of each use: catalog codes, and ids of the workspace's own (CR-180). */
export interface SiteSignalsDraft {
  readonly required: readonly string[];
  readonly excluded: readonly string[];
  readonly boosted: readonly string[];
  readonly why: string;
}

export const NO_SITE_SIGNALS: SiteSignalsDraft = {
  required: [],
  excluded: [],
  boosted: [],
  why: "",
};

/** How the draft uses `code`. */
export function useOf(part: SiteSignalsDraft, code: string): SignalUse {
  if (part.required.includes(code)) return "required";
  if (part.excluded.includes(code)) return "excluded";
  if (part.boosted.includes(code)) return "boosted";
  return "off";
}

/** The part with `code` used as `use` (and in no other list). */
export function withUse(part: SiteSignalsDraft, code: string, use: SignalUse): SiteSignalsDraft {
  const without = (list: readonly string[]) => list.filter((each) => each !== code);
  const add = (list: readonly string[], kind: SignalUse) =>
    use === kind ? [...without(list), code] : without(list);
  return {
    required: add(part.required, "required"),
    excluded: add(part.excluded, "excluded"),
    boosted: add(part.boosted, "boosted"),
    why: part.why,
  };
}

export const EMPTY_LINES: Lines = { values: [""], why: "" };

export const EMPTY_DRAFT: PersonaDraft = {
  name: "",
  offerId: "",
  titles: EMPTY_LINES,
  signals: EMPTY_LINES,
  pains: EMPTY_LINES,
  keywords: EMPTY_LINES,
  negatives: EMPTY_LINES,
  disqualifiers: EMPTY_LINES,
  mustHaves: EMPTY_LINES,
  untitled: false,
  seniority: { values: [], why: "" },
  companies: { industries: [""], employeesMin: "", employeesMax: "", locations: [""], why: "" },
  research: {
    pages: [""],
    maxPages: String(RESEARCH_MAX_PAGES),
    fitThreshold: FIT_THRESHOLD_DEFAULT,
    why: "",
  },
  siteSignals: NO_SITE_SIGNALS,
};

/** A list shows one empty line at least. */
const lines = (values: readonly string[]) => (values.length === 0 ? [""] : [...values]);
const numberText = (value: number | null) => (value === null ? "" : String(value));

/** The form's fields for a saved version. */
export function draftOf(persona: Persona): PersonaDraft {
  const part = (key: LinePart): Lines => ({
    values: lines(persona[key].values),
    why: persona[key].why ?? "",
  });
  const { companies, research } = persona;
  return {
    name: persona.name,
    offerId: persona.offer?.id ?? "",
    titles: part("titles"),
    signals: part("signals"),
    pains: part("pains"),
    keywords: part("keywords"),
    negatives: part("negatives"),
    disqualifiers: part("disqualifiers"),
    mustHaves: part("mustHaves"),
    untitled: persona.untitled,
    seniority: { values: [...persona.seniority.values], why: persona.seniority.why ?? "" },
    companies: {
      industries: lines(companies.industries),
      employeesMin: numberText(companies.employeesMin),
      employeesMax: numberText(companies.employeesMax),
      locations: lines(companies.locations),
      why: companies.why ?? "",
    },
    research: {
      pages: lines(research.pages),
      maxPages: String(research.maxPages),
      fitThreshold: research.fitThreshold,
      why: research.why ?? "",
    },
    siteSignals: {
      required: persona.siteSignals.required,
      excluded: persona.siteSignals.excluded,
      boosted: persona.siteSignals.boosted,
      why: persona.siteSignals.why ?? "",
    },
  };
}

const kept = (values: readonly string[]) =>
  values.map((value) => value.trim()).filter((value) => value !== "");
const note = (why: string) => (why.trim() === "" ? null : why.trim());
/** A whole number from the text typed, or null when blank or not one. */
function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/** The body the API takes. */
export function bodyOf(draft: PersonaDraft): PersonaInput {
  const saved = ({ values, why }: Lines) => ({ values: kept(values), why: note(why) });
  const part = (key: Exclude<LinePart, "mustHaves">) => saved(draft[key]);
  const { companies, research } = draft;
  return {
    name: draft.name.trim(),
    offerId: draft.offerId === "" ? null : draft.offerId,
    titles: part("titles"),
    seniority: {
      values: SENIORITY_ORDER.filter((level) => draft.seniority.values.includes(level)),
      why: note(draft.seniority.why),
    },
    companies: {
      industries: kept(companies.industries),
      employeesMin: wholeNumber(companies.employeesMin),
      employeesMax: wholeNumber(companies.employeesMax),
      locations: kept(companies.locations),
      why: note(companies.why),
    },
    signals: part("signals"),
    keywords: part("keywords"),
    negatives: part("negatives"),
    pains: part("pains"),
    disqualifiers: part("disqualifiers"),
    ...(draft.untitled === undefined ? {} : { untitled: draft.untitled }),
    ...(draft.mustHaves === undefined ? {} : { mustHaves: saved(draft.mustHaves) }),
    research: {
      pages: kept(research.pages),
      maxPages: wholeNumber(research.maxPages) ?? RESEARCH_MAX_PAGES,
      fitThreshold: research.fitThreshold,
      why: note(research.why),
    },
    ...(draft.siteSignals === undefined
      ? {}
      : {
          siteSignals: {
            required: [...draft.siteSignals.required],
            excluded: [...draft.siteSignals.excluded],
            boosted: [...draft.siteSignals.boosted],
            why: note(draft.siteSignals.why),
          },
        }),
  };
}

function inRange(text: string, low: number, high: number, blankAllowed: boolean): boolean {
  if (text.trim() === "") return blankAllowed;
  const value = wholeNumber(text);
  return value !== null && value >= low && value <= high;
}

/** What stops the draft being saved, by field, or an empty object. */
export function problemsOf(draft: PersonaDraft): Record<string, PersonasWord> {
  const problems: Record<string, PersonasWord> = {};
  if (draft.name.trim() === "") problems["name"] = "personas.check.name";
  const { employeesMin, employeesMax } = draft.companies;
  const low = wholeNumber(employeesMin);
  const high = wholeNumber(employeesMax);
  const typed = (text: string, value: number | null) => text.trim() === "" || value !== null;
  if (!typed(employeesMin, low) || !typed(employeesMax, high) || (low ?? 0) > (high ?? Infinity))
    problems["employees"] = "personas.check.employees";
  if (!inRange(draft.research.maxPages, 1, RESEARCH_MAX_PAGES, false))
    problems["maxPages"] = "personas.check.maxPages";
  return problems;
}

export function canAddLine(values: readonly string[]): boolean {
  return values.length < PERSONA_LIST_ITEMS_MAX;
}
