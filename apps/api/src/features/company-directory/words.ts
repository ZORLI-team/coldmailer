/**
 * The words of the directory (CR-195): a kind's key as a person reads it, the
 * everyday words that find it, and a place in one line.
 */
import type { DirectoryKind, DirectoryRow } from "@ce/core/company-directory";

const CAPITALS: Readonly<Record<string, string>> = { b2b: "B2B", it: "IT", atm: "ATM" };

/** `b2b_dental_lab` as "B2B dental lab". */
export function labelOf(key: string): string {
  const words = key
    .split("_")
    .map((word) => CAPITALS[word] ?? word)
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What people call a business whose kind is named after the trade, by a word of the kind. */
const CALLED: Readonly<Record<string, readonly string[]>> = {
  accountant: ["accounting", "bookkeeper", "cpa"],
  accounting: ["accountant", "bookkeeper", "cpa"],
  attorney: ["lawyer", "solicitor"],
  auto: ["car"],
  automotive: ["car", "garage"],
  contractor: ["builder"],
  dental: ["dentist"],
  electrical: ["electrician"],
  employment: ["recruiter", "recruitment", "staffing"],
  hvac: ["heating", "cooling"],
  internet: ["saas", "startup"],
  landscaping: ["landscaper", "gardener"],
  law: ["lawyer", "solicitor"],
  marketing: ["marketer"],
  plumbing: ["plumber"],
  real: ["realtor"],
  roofing: ["roofer"],
  recruiting: ["recruiter", "recruitment"],
  software: ["saas", "app", "startup"],
  veterinary: ["vet", "veterinarian"],
};

/** Other words that find a kind: what it is part of, and what people call it. */
export function keywordsOf(key: string, path: string): string[] {
  const words = path.split(/[/_]/);
  const own = new Set(key.split("_"));
  const others = words.filter((word) => !own.has(word));
  return [...new Set([...others, ...words.flatMap((word) => CALLED[word] ?? [])])];
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// Folding every row costs more than reading it, so plain ASCII skips it.
const ASCII = /^[\x20-\x7e]*$/;
export const folded = (text: string) => (ASCII.test(text) ? text.toLowerCase() : plain(text));

/** The kinds the words fit, best first: named so, then found by another word, then the largest. */
export function kindsFor(
  kinds: Readonly<Record<string, DirectoryKind>>,
  words: string,
): [string, DirectoryKind][] {
  const typed = folded(words)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  const starts = (text: readonly string[]) =>
    typed.every((word) => text.some((each) => each.startsWith(word)));
  const ranked = Object.entries(kinds).flatMap(([key, kind]) => {
    const name = key.split("_");
    const rank = starts(name) ? 0 : starts([...name, ...keywordsOf(key, kind.path)]) ? 1 : 2;
    return rank === 2 ? [] : [{ entry: [key, kind] as [string, DirectoryKind], rank }];
  });
  ranked.sort((a, b) => a.rank - b.rank || b.entry[1].rows - a.entry[1].rows);
  return ranked.map(({ entry }) => entry);
}

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (code: string) => COUNTRY_NAMES.of(code) ?? code;

/** "Austin, TX, United States", with what is known. */
export const placeOf = ({ town, region }: DirectoryRow, country: string) =>
  [town, region, countryName(country)].filter((part) => part !== "").join(", ");
