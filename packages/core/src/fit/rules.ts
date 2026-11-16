/**
 * The persona's hard rules (F-038, AC-F038-1), run before any model call:
 * a company outside the persona's staff range, outside every region it
 * names, or showing one of its disqualifiers or negative keywords is
 * rejected with the rule and a plain reason. A rule decides only on what it
 * can read: an unknown size or an unknown place never rejects; the model
 * weighs it instead.
 */
import { countriesOf, countriesOfAll } from "./regions.ts";

export const FIT_RULES = Object.freeze(["size", "region", "disqualifier"] as const);
export type FitRule = (typeof FIT_RULES)[number];

/** What the rules read of a persona version. */
export interface FitPersona {
  readonly employeesMin: number | null;
  readonly employeesMax: number | null;
  readonly locations: readonly string[];
  readonly disqualifiers: readonly string[];
  readonly negatives: readonly string[];
}

/** What the rules read of a company: what an import named, and what research found. */
export interface FitCompany {
  readonly employees: number | null;
  readonly location: string | null;
  readonly industry: string | null;
  /** Research's words on its size ("about 60 people"), or null. */
  readonly teamSize: string | null;
  readonly locations: readonly string[];
  /** The brief and what research said it does and for whom. */
  readonly text: readonly string[];
}

export type RuleVerdict =
  | { readonly passed: true }
  | {
      readonly passed: false;
      readonly rule: FitRule;
      /** One plain line saying why. */
      readonly reason: string;
    };

const PASSED: RuleVerdict = Object.freeze({ passed: true });

/** The staff range a team size names: "about 60 people" is 60, "11-50" is 11 to 50, "1,200" is 1200. */
export function staffRangeOf(text: string | null): { low: number; high: number } | null {
  if (text === null) return null;
  const match = /(\d[\d,.]*)(?:\s*(?:-|–|to)\s*(\d[\d,.]*))?/.exec(text);
  if (match === null) return null;
  const read = (value: string) => Number.parseInt(value.replace(/[,.]/g, ""), 10);
  const low = read(match[1] ?? "");
  const high = match[2] === undefined ? low : read(match[2]);
  return Number.isFinite(low) && Number.isFinite(high) ? { low, high: Math.max(low, high) } : null;
}

function sizeRule(persona: FitPersona, company: FitCompany): RuleVerdict {
  const range =
    company.employees === null
      ? staffRangeOf(company.teamSize)
      : { low: company.employees, high: company.employees };
  if (range === null) return PASSED;
  const { employeesMin: min, employeesMax: max } = persona;
  const size = range.low === range.high ? `${range.low}` : `${range.low} to ${range.high}`;
  if (min !== null && range.high < min)
    return { passed: false, rule: "size", reason: `${size} people, fewer than the ${min} wanted.` };
  if (max !== null && range.low > max)
    return { passed: false, rule: "size", reason: `${size} people, more than the ${max} wanted.` };
  return PASSED;
}

function regionRule(persona: FitPersona, company: FitCompany): RuleVerdict {
  if (persona.locations.length === 0) return PASSED;
  const wanted = countriesOfAll(persona.locations);
  if (wanted === null) return PASSED;
  const places = [company.location, ...company.locations].filter(
    (place): place is string => place !== null && place.trim() !== "",
  );
  const known = places.filter((place) => countriesOf(place).size > 0);
  if (known.length === 0) return PASSED;
  const inside = known.some((place) => [...countriesOf(place)].some((code) => wanted.has(code)));
  if (inside) return PASSED;
  return {
    passed: false,
    rule: "region",
    reason: `Based in ${known.join("; ")}, outside ${persona.locations.join(", ")}.`,
  };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when `phrase` appears in `text` as whole words, ignoring case and spacing. */
export function mentions(text: string, phrase: string): boolean {
  const words = phrase.trim().split(/\s+/).filter(Boolean).map(escape);
  if (words.length === 0) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${words.join("\\s+")}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

function disqualifierRule(persona: FitPersona, company: FitCompany): RuleVerdict {
  const text = [company.industry ?? "", ...company.text].join("\n");
  for (const phrase of [...persona.disqualifiers, ...persona.negatives])
    if (mentions(text, phrase))
      return { passed: false, rule: "disqualifier", reason: `Mentions “${phrase.trim()}”.` };
  return PASSED;
}

/** Runs the rules in order (size, region, disqualifier); the first that rejects decides. */
export function checkFitRules(persona: FitPersona, company: FitCompany): RuleVerdict {
  for (const rule of [sizeRule, regionRule, disqualifierRule]) {
    const verdict = rule(persona, company);
    if (!verdict.passed) return verdict;
  }
  return PASSED;
}
