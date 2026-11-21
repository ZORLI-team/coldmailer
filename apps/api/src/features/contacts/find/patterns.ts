/**
 * Address patterns and how a domain's pattern is learned (AC-F039-2). A
 * pattern turns a person's name into the part before the `@`
 * (`first.last` gives `priya.shah`). The domain's pattern is the one most
 * known addresses there follow (addresses seen on its pages or imported,
 * each beside the name of its person); ties go to the more common pattern,
 * in the order below. A learned pattern backed by fewer than
 * CONTACT_PATTERN_MIN_EXAMPLES addresses is weak: an address made from it
 * is only risky.
 */
import { CONTACT_PATTERN_MIN_EXAMPLES } from "@ce/core/constants";
import { folded, type PersonName } from "./names.ts";

/** The patterns, most common first. */
export const EMAIL_PATTERNS = Object.freeze([
  "first.last",
  "first",
  "flast",
  "firstlast",
  "f.last",
  "first_last",
  "first-last",
  "firstl",
  "last",
  "last.first",
  "lastfirst",
  "lastf",
] as const);
export type EmailPattern = (typeof EMAIL_PATTERNS)[number];

export function isEmailPattern(value: string | null): value is EmailPattern {
  return EMAIL_PATTERNS.some((pattern) => pattern === value);
}

/** The part before the `@` that `pattern` makes of `name`, or null when it needs a last name there is not. */
export function localPartFor(pattern: EmailPattern, name: PersonName): string | null {
  const first = folded(name.first);
  const last = name.last === null ? "" : folded(name.last);
  if (first === "") return null;
  if (pattern === "first") return first;
  if (last === "") return null;
  const f = first.slice(0, 1);
  const l = last.slice(0, 1);
  const parts: Record<Exclude<EmailPattern, "first">, string> = {
    "first.last": `${first}.${last}`,
    flast: `${f}${last}`,
    firstlast: `${first}${last}`,
    "f.last": `${f}.${last}`,
    first_last: `${first}_${last}`,
    "first-last": `${first}-${last}`,
    firstl: `${first}${l}`,
    last,
    "last.first": `${last}.${first}`,
    lastfirst: `${last}${first}`,
    lastf: `${last}${f}`,
  };
  return parts[pattern];
}

/** The patterns that make `localPart` from `name`. */
export function patternsOf(name: PersonName, localPart: string): EmailPattern[] {
  const wanted = localPart.toLowerCase();
  return EMAIL_PATTERNS.filter((pattern) => localPartFor(pattern, name) === wanted);
}

/** A known address beside the name of its person. */
export interface PatternExample {
  readonly name: PersonName;
  readonly address: string;
}

export interface LearnedPattern {
  readonly pattern: EmailPattern;
  /** How many known addresses follow it. */
  readonly examples: number;
  /** True when enough addresses back it (CONTACT_PATTERN_MIN_EXAMPLES). */
  readonly confident: boolean;
}

/** The pattern most of `examples` at `domain` follow, or null when none follows one. */
export function learnPattern(
  examples: readonly PatternExample[],
  domain: string,
): LearnedPattern | null {
  const counts = new Map<EmailPattern, number>();
  const seen = new Set<string>();
  for (const example of examples) {
    const address = example.address.toLowerCase();
    const at = address.lastIndexOf("@");
    if (address.slice(at + 1) !== domain || seen.has(address)) continue;
    seen.add(address);
    for (const pattern of patternsOf(example.name, address.slice(0, at)))
      counts.set(pattern, (counts.get(pattern) ?? 0) + 1);
  }
  let best: LearnedPattern | null = null;
  for (const pattern of EMAIL_PATTERNS) {
    const count = counts.get(pattern) ?? 0;
    if (count > (best?.examples ?? 0))
      best = { pattern, examples: count, confident: count >= CONTACT_PATTERN_MIN_EXAMPLES };
  }
  return best;
}

/** The address `pattern` makes for `name` at `domain`, or null. */
export function addressFor(pattern: EmailPattern, name: PersonName, domain: string): string | null {
  const local = localPartFor(pattern, name);
  return local === null ? null : `${local}@${domain}`;
}
