/**
 * The persona's hard rules (F-038, AC-F038-1), run before the answers:
 * a company outside the persona's staff range, outside every region it
 * names, or showing one of its disqualifiers or negative keywords is
 * rejected with the rule and a plain reason. So is one whose pages lacked a
 * site signal the persona requires, or showed one it excludes (CR-141). A
 * rule decides only on what it can read: an unknown size, an unknown place
 * or pages never read never reject; the agent's answers decide instead.
 */
import { ownSignalAbsent, siteSignalOf } from "../site-signals/index.ts";
import { countriesOf, countriesOfAll } from "./regions.ts";

export const FIT_RULES = Object.freeze(["size", "region", "disqualifier", "signal"] as const);
export type FitRule = (typeof FIT_RULES)[number];

/** Every rule that can turn a company away: also something it must have and does not (CR-185). */
export const FIT_TURN_AWAY_RULES = Object.freeze([...FIT_RULES, "must_have"] as const);
export type FitTurnAwayRule = (typeof FIT_TURN_AWAY_RULES)[number];

/** What the rules read of a persona version. */
export interface FitPersona {
  readonly employeesMin: number | null;
  readonly employeesMax: number | null;
  readonly locations: readonly string[];
  readonly disqualifiers: readonly string[];
  readonly negatives: readonly string[];
  /** Site signal codes a company must show, and must not show (CR-141); none when absent. */
  readonly siteSignals?: {
    readonly required: readonly string[];
    readonly excluded: readonly string[];
  };
}

/** What research's latest read of the company's pages saw (CR-141): codes seen and not seen. */
export interface FitSiteSignals {
  readonly present: readonly string[];
  readonly absent: readonly string[];
  /** How many pages were read. */
  readonly pagesChecked: number;
  /** The names of the workspace's own signals among them, by id (CR-180). */
  readonly names?: Readonly<Record<string, string>>;
}

/** What a signal seen, or looked for and not seen, says: the catalog's words or the own signal's name. */
export function signalWords(
  code: string,
  present: boolean,
  seen: Pick<FitSiteSignals, "names"> | null = null,
): string {
  const definition = siteSignalOf(code);
  if (definition !== null) return present ? definition.label : definition.absentLabel;
  const name = seen?.names?.[code];
  if (name === undefined) return code;
  return present ? name : ownSignalAbsent(name);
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
  /** The site signals its pages showed, or null/absent when none was read. */
  readonly siteSignals?: FitSiteSignals | null;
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

function signalRule(persona: FitPersona, company: FitCompany): RuleVerdict {
  const wanted = persona.siteSignals;
  const seen = company.siteSignals ?? null;
  if (wanted === undefined || seen === null) return PASSED;
  const pages = `${seen.pagesChecked} ${seen.pagesChecked === 1 ? "page" : "pages"}`;
  for (const code of wanted.required)
    if (seen.absent.includes(code))
      return {
        passed: false,
        rule: "signal",
        reason: `${signalWords(code, false, seen)} on the ${pages} read, and the persona requires it.`,
      };
  for (const code of wanted.excluded)
    if (seen.present.includes(code))
      return {
        passed: false,
        rule: "signal",
        reason: `${signalWords(code, true, seen)}, which the persona rules out.`,
      };
  return PASSED;
}

/** Runs the rules in order (size, region, disqualifier, signal); the first that rejects decides. */
export function checkFitRules(persona: FitPersona, company: FitCompany): RuleVerdict {
  for (const rule of [sizeRule, regionRule, disqualifierRule, signalRule]) {
    const verdict = rule(persona, company);
    if (!verdict.passed) return verdict;
  }
  return PASSED;
}
