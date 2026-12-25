/**
 * How the company directory is stored in R2 (CR-195). It is a copy of open
 * data that `scripts/company-directory.mjs` writes; the Worker only reads it.
 *
 * - `company-directory/current.json` (`DirectoryManifest`): which release is
 *   in use. It is written last, so a half-finished upload is never read.
 * - `<release>/<country>.json` (`CountryIndex`): the kinds of business in one
 *   country, its regions, and where each kind's rows are in the data file.
 * - `<release>/<country>.bin`: gzip members one after another, each a block of
 *   rows of one kind, sorted by region, so a search reads only the blocks it
 *   needs. A row is one line: name, domain, region, town, the number of places
 *   and the size, separated by tabs. A company may have a row in two kinds.
 *
 * The script and the API both take the layout from here.
 */
export const DIRECTORY_FORMAT = 1;
export const DIRECTORY_PREFIX = "company-directory/";
export const MANIFEST_KEY = `${DIRECTORY_PREFIX}current.json`;

/** How many people work somewhere, as People Data Labs bands it (CR-198), smallest first. */
export const COMPANY_SIZES = [
  "1-10",
  "11-50",
  "51-200",
  "201-500",
  "501-1000",
  "1001-5000",
  "5001-10000",
  "10001+",
] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export interface DirectoryManifest {
  readonly format: number;
  /** The data's own release name, such as `2026-12-16.0`. */
  readonly release: string;
  /** Who the data is from, shown wherever it is. */
  readonly attribution: string;
  /** Whether any company's size is known; only a list with a source of sizes has them. */
  readonly sizes: boolean;
  readonly countries: readonly { readonly code: string; readonly companies: number }[];
}

/** Offset and length in the data file, rows, and the first and last region in it. */
export type DirectoryBlock = readonly [
  offset: number,
  length: number,
  rows: number,
  firstRegion: string,
  lastRegion: string,
];

export interface DirectoryKind {
  /** The kind and what it is part of, widest first: `health_care/dental_clinic`. */
  readonly path: string;
  readonly rows: number;
  readonly blocks: readonly DirectoryBlock[];
}

export interface CountryIndex {
  readonly country: string;
  readonly companies: number;
  /** A region's code and its biggest towns, which say which region it is. */
  readonly regions: readonly {
    readonly code: string;
    readonly companies: number;
    readonly towns: readonly string[];
  }[];
  /** By key, such as `dental_clinic`. */
  readonly kinds: Readonly<Record<string, DirectoryKind>>;
}

export interface DirectoryRow {
  readonly name: string;
  readonly domain: string;
  /** Without the country: `NY`. Empty when not known. */
  readonly region: string;
  readonly town: string;
  /** How many places name this website. */
  readonly places: number;
  /** Null when not known. */
  readonly size: CompanySize | null;
}

export const indexKey = (release: string, country: string) =>
  `${DIRECTORY_PREFIX}${release}/${country}.json`;
export const dataKey = (release: string, country: string) =>
  `${DIRECTORY_PREFIX}${release}/${country}.bin`;

const sizeOf = (text: string) => COMPANY_SIZES.find((size) => size === text) ?? null;

/** One line of a block. */
export function rowOf(line: string): DirectoryRow {
  const [name = "", domain = "", region = "", town = "", places = "1", size = ""] =
    line.split("\t");
  return { name, domain, region, town, places: Number(places), size: sizeOf(size) };
}

/** Whether a block may hold rows of a region; every block may when none is asked for. */
export function mayHold(block: DirectoryBlock, region: string | null): boolean {
  return region === null || (block[3] <= region && region <= block[4]);
}
