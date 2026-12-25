// @ts-check
/**
 * Writes the company directory's files (CR-195) from sorted lines. The
 * layout is described and read in
 * `packages/core/src/company-directory/`.
 */
import { DIRECTORY_FORMAT } from "@ce/core/company-directory";
import { DIRECTORY_BLOCK_ROWS } from "@ce/core/constants";
import { gzipSync } from "node:zlib";

/** The biggest towns kept for a region, to say which region a code is. */
const REGION_TOWNS = 3;

/**
 * @typedef {[offset: number, length: number, rows: number, first: string, last: string]} Block
 * @typedef {{ path: string, rows: number, blocks: Block[] }} Kind
 * @typedef {{ code: string, companies: number, towns: Map<string, number> }} Region
 * @typedef {{ name: string, data: Uint8Array }} Out
 */

class Country {
  /** @param {string} code @param {(chunk: Uint8Array) => void} append @param {number} blockRows */
  constructor(code, append, blockRows) {
    this.code = code;
    this.append = append;
    this.blockRows = blockRows;
    this.companies = 0;
    this.sized = false;
    this.offset = 0;
    /** @type {Map<string, Kind>} */
    this.kinds = new Map();
    /** @type {Map<string, Region>} */
    this.regions = new Map();
    /** @type {string[]} */
    this.lines = [];
    this.kind = "";
    this.first = "";
    this.last = "";
  }

  /** @param {string[]} fields kind, path, name, domain, region, town, places, size, counted */
  add(fields) {
    const [kind = "", path = "", name = "", domain = "", region = "", town = ""] = fields;
    const [places = "1", size = "", counted = "1"] = fields.slice(6);
    if (kind !== this.kind || this.lines.length >= this.blockRows) this.flush();
    if (this.lines.length === 0) this.first = region;
    this.kind = kind;
    this.last = region;
    this.lines.push([name, domain, region, town, places, size].join("\t"));
    if (size !== "") this.sized = true;
    const known = this.kinds.get(kind);
    if (known === undefined) this.kinds.set(kind, { path, rows: 0, blocks: [] });
    // Both sources may have the kind; the longer path says what it is part of.
    else if (path.length > known.path.length) known.path = path;
    // A company's second kind.
    if (counted === "0") return;
    this.companies += 1;
    if (region === "") return;
    const seen = this.regions.get(region) ?? { code: region, companies: 0, towns: new Map() };
    seen.companies += 1;
    if (town !== "") seen.towns.set(town, (seen.towns.get(town) ?? 0) + 1);
    this.regions.set(region, seen);
  }

  flush() {
    const kind = this.kinds.get(this.kind);
    if (kind === undefined || this.lines.length === 0) return;
    const block = gzipSync(this.lines.join("\n"));
    this.append(block);
    kind.blocks.push([this.offset, block.length, this.lines.length, this.first, this.last]);
    kind.rows += this.lines.length;
    this.offset += block.length;
    this.lines = [];
  }

  index() {
    this.flush();
    const regions = [...this.regions.values()].map(({ code, companies, towns }) => ({
      code,
      companies,
      towns: [...towns]
        .sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))
        .slice(0, REGION_TOWNS)
        .map(([town]) => town),
    }));
    regions.sort((a, b) => (a.code < b.code ? -1 : 1));
    return {
      country: this.code,
      companies: this.companies,
      regions,
      kinds: Object.fromEntries(this.kinds),
    };
  }
}

/**
 * Packs the lines of `companiesQuery` into one index and one data file per
 * country, and answers the manifest, which is to be uploaded last.
 * @param {AsyncIterable<string>} lines
 * @param {{ release: string, attribution: string, append: (name: string, data: Uint8Array | string) => void, blockRows?: number }} options
 */
export async function packDirectory(lines, options) {
  const { release, attribution, append, blockRows = DIRECTORY_BLOCK_ROWS } = options;
  /** @type {{ code: string, companies: number }[]} */
  const countries = [];
  /** @type {Country | null} */
  let current = null;
  let sizes = false;
  const close = () => {
    if (current === null) return;
    append(`${current.code}.json`, JSON.stringify(current.index()));
    countries.push({ code: current.code, companies: current.companies });
    sizes ||= current.sized;
  };
  for await (const line of lines) {
    if (line === "") continue;
    const [code = "", ...fields] = line.split("\t");
    if (current?.code !== code) {
      close();
      current = new Country(code, (chunk) => append(`${code}.bin`, chunk), blockRows);
    }
    current.add(fields);
  }
  close();
  if (countries.length === 0) throw new Error("no companies were found; nothing was written");
  return { format: DIRECTORY_FORMAT, release, attribution, sizes, countries };
}
