/**
 * Reads the company directory from R2 (CR-195): the manifest, a country's
 * index, and the rows a search asks for. A search reads the blocks of its
 * kinds in order, only those that may hold its region, until a page is full
 * or DIRECTORY_BLOCKS_PER_SEARCH are read; `next` goes on from there.
 */
import { DIRECTORY_BLOCKS_PER_SEARCH } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { DIRECTORY_ERRORS } from "./errors.ts";
import {
  dataKey,
  DIRECTORY_FORMAT,
  indexKey,
  MANIFEST_KEY,
  mayHold,
  rowOf,
  type CompanySize,
  type CountryIndex,
  type DirectoryBlock,
  type DirectoryManifest,
  type DirectoryRow,
} from "@ce/core/company-directory";
import { folded } from "./words.ts";

export type DirectoryStore = Pick<R2Bucket, "get">;

/** The list in use, or null while the instance has none this version can read. */
export async function directoryManifest(store: DirectoryStore): Promise<DirectoryManifest | null> {
  const manifest = await (await store.get(MANIFEST_KEY))?.json<DirectoryManifest>();
  return manifest?.format === DIRECTORY_FORMAT ? manifest : null;
}

export async function countryIndex(
  store: DirectoryStore,
  country: string,
): Promise<{ manifest: DirectoryManifest; index: CountryIndex }> {
  const manifest = await directoryManifest(store);
  if (manifest === null) throw new AppError(DIRECTORY_ERRORS.notLoaded);
  const known = manifest.countries.some(({ code }) => code === country);
  const file = known ? await store.get(indexKey(manifest.release, country)) : null;
  if (file === null) throw new AppError(DIRECTORY_ERRORS.unknownCountry);
  return { manifest, index: await file.json<CountryIndex>() };
}

export interface DirectorySearch {
  readonly kinds: readonly string[];
  readonly region: string | null;
  /** Part of the town's name, in any case and with or without accents. */
  readonly town: string | null;
  /** Part of the company's name or domain. */
  readonly name: string | null;
  /** Only companies known to have one of these sizes; any when empty. */
  readonly sizes: readonly CompanySize[];
  readonly cursor: string | null;
  readonly limit: number;
}

export interface FoundRow extends DirectoryRow {
  readonly kind: string;
}

const CURSOR = /^(\d{1,7})\.(\d{1,7})$/;

function startOf(cursor: string | null): { block: number; row: number } {
  if (cursor === null) return { block: 0, row: 0 };
  const match = CURSOR.exec(cursor);
  if (match === null) throw new AppError(DIRECTORY_ERRORS.badCursor);
  return { block: Number(match[1]), row: Number(match[2]) };
}

async function linesOf(store: DirectoryStore, key: string, block: DirectoryBlock) {
  const [offset, length] = block;
  const part = await store.get(key, { range: { offset, length } });
  // The files of a release never change, so a missing one means it was removed meanwhile.
  if (part === null) throw new AppError(DIRECTORY_ERRORS.notLoaded);
  const text = await new Response(part.body.pipeThrough(new DecompressionStream("gzip"))).text();
  return text.split("\n");
}

function matcherOf({ region, town, name, sizes }: DirectorySearch): (row: DirectoryRow) => boolean {
  const [inTown, inName] = [town, name].map((text) => (text === null ? null : folded(text)));
  return (row) =>
    (region === null || row.region === region) &&
    (sizes.length === 0 || (row.size !== null && sizes.includes(row.size))) &&
    (inTown == null || folded(row.town).includes(inTown)) &&
    (inName == null || row.domain.includes(inName) || folded(row.name).includes(inName));
}

export async function searchDirectory(
  store: DirectoryStore,
  release: string,
  index: CountryIndex,
  search: DirectorySearch,
): Promise<{ items: FoundRow[]; next: string | null }> {
  const blocks = [...new Set(search.kinds)].flatMap((kind) => {
    const known = Object.hasOwn(index.kinds, kind) ? index.kinds[kind] : undefined;
    if (known === undefined)
      throw new AppError(DIRECTORY_ERRORS.unknownKind, { details: { kind } });
    return known.blocks
      .filter((block) => mayHold(block, search.region))
      .map((block) => ({ kind, block }));
  });
  const matches = matcherOf(search);
  const start = startOf(search.cursor);
  const end = Math.min(blocks.length, start.block + DIRECTORY_BLOCKS_PER_SEARCH);
  const key = dataKey(release, index.country);
  const items: FoundRow[] = [];
  // A company of two kinds is in the file under each (CR-222).
  const listed = new Set<string>();
  for (let at = start.block; at < end; at += 1) {
    const each = blocks[at];
    if (each === undefined) break;
    const lines = await linesOf(store, key, each.block);
    for (let row = at === start.block ? start.row : 0; row < lines.length; row += 1) {
      const found = rowOf(lines[row] ?? "");
      if (listed.has(found.domain) || !matches(found)) continue;
      // One more than a page is there, so the next page starts with it and is never empty.
      if (items.length === search.limit) return { items, next: `${String(at)}.${String(row)}` };
      listed.add(found.domain);
      items.push({ ...found, kind: each.kind });
    }
  }
  return { items, next: end < blocks.length ? `${String(end)}.0` : null };
}
