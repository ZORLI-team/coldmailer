/**
 * A person's name as contact finding uses it: the name as written, its
 * first and last part (titles such as "Dr" and suffixes such as "Jr" left
 * out; a middle name is ignored), and each part folded for an address:
 * accents removed, lower case, letters only ("Zoë O'Brien-Hall" gives
 * `zoe` and `obrienhall`). A name in another script is a name too (CR-257):
 * it folds to nothing, so no address is ever made from it.
 */

export interface PersonName {
  /** As written, whitespace folded. */
  readonly full: string;
  readonly first: string;
  /** Null when only one name is known. */
  readonly last: string | null;
}

const PREFIXES: ReadonlySet<string> = new Set(["dr", "mr", "mrs", "ms", "mx", "prof", "sir"]);
const SUFFIXES: ReadonlySet<string> = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "mba", "md"]);

/** Written small inside a name: "Ludwig van der Berg", "Ana de la Cruz" (CR-249). */
export const PARTICLES: ReadonlySet<string> = new Set(
  "van von der den de del della di da do dos das du la le ter ten zu bin al el y e".split(" "),
);

/** Whether companies differ in how they write this name in an address: `berg@` or `vandenberg@`. */
export const hasParticle = (written: string): boolean =>
  written.split(/\s+/).some((word) => PARTICLES.has(word));

const bare = (word: string) => word.toLowerCase().replace(/[.,]/g, "");

/** Written family name first, often without a space: only the whole name greets the person. */
const FAMILY_NAME_FIRST =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** The name's parts, or null when it holds no name. */
export function nameParts(written: string): PersonName | null {
  const full = written.replace(/\s+/g, " ").trim();
  const words = full.split(" ").filter((word) => word !== "");
  while (words.length > 1 && PREFIXES.has(bare(words[0] ?? ""))) words.shift();
  while (words.length > 1 && SUFFIXES.has(bare(words.at(-1) ?? ""))) words.pop();
  const [first] = words;
  if (first === undefined || !/\p{L}/u.test(first)) return null;
  if (FAMILY_NAME_FIRST.test(full)) return { full, first: full, last: null };
  const last = words.length > 1 ? (words.at(-1) ?? null) : null;
  return { full, first, last: last === null || folded(last) === "" ? null : last };
}

/** A name part as it appears in an address: no accents, lower case, letters a to z only. */
export function folded(part: string): string {
  return part
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z]/g, "");
}
