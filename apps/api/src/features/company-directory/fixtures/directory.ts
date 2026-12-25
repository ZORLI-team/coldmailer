/**
 * A small company list in local R2 for the Workers tests, in the layout of
 * `@ce/core/company-directory`: two blocks of dentists (New York is in both) and one of
 * software companies. Domains are reserved ones.
 */
import { env } from "cloudflare:workers";
import {
  dataKey,
  DIRECTORY_FORMAT,
  indexKey,
  MANIFEST_KEY,
  type DirectoryBlock,
} from "@ce/core/company-directory";

const RELEASE = "2026-12-16.0";

type Line = readonly [
  name: string,
  domain: string,
  region: string,
  town: string,
  places: number,
  size?: string,
];

export const DENTISTS: readonly (readonly Line[])[] = [
  [
    ["Pine Dental", "pinedental.example", "CA", "Fresno", 1],
    ["Kiln Dental", "kilndental.example", "NY", "Albany", 2],
  ],
  [
    ["Lumen Dental", "lumendental.example", "NY", "Buffalo", 1, "11-50"],
    ["Crête Dental", "cretedental.example", "NY", "Montréal Falls", 1],
  ],
];
const SOFTWARE: readonly (readonly Line[])[] = [
  [["Northwind Software", "northwind.example", "TX", "Austin", 1, "51-200"]],
];

async function gzip(text: string): Promise<Uint8Array> {
  const packed = new Response(text).body?.pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(packed).arrayBuffer());
}

/** Loads the list; `blocks` are the dentists', a page's worth or more when a test needs it. */
export async function loadDirectory(blocks: readonly (readonly Line[])[] = DENTISTS) {
  const parts: Uint8Array[] = [];
  let offset = 0;
  const pack = async (lines: readonly Line[]): Promise<DirectoryBlock> => {
    const data = await gzip(lines.map((line) => line.join("\t")).join("\n"));
    const at = offset;
    parts.push(data);
    offset += data.length;
    return [at, data.length, lines.length, lines[0]?.[2] ?? "", lines.at(-1)?.[2] ?? ""];
  };
  const kind = async (path: string, all: readonly (readonly Line[])[]) => {
    const packed: DirectoryBlock[] = [];
    for (const lines of all) packed.push(await pack(lines));
    return { path, rows: all.flat().length, blocks: packed };
  };
  const kinds = {
    dental_clinic: await kind("health_care/outpatient_care_facility/dental_clinic", blocks),
    software_development: await kind("b2b/software_development", SOFTWARE),
  };
  const companies = blocks.flat().length + SOFTWARE.flat().length;
  const regions = [
    { code: "CA", companies: 1, towns: ["Fresno"] },
    { code: "NY", companies: 3, towns: ["Albany", "Buffalo"] },
    { code: "TX", companies: 1, towns: ["Austin"] },
  ];
  await env.BLOBS.put(dataKey(RELEASE, "US"), await new Blob(parts).arrayBuffer());
  await env.BLOBS.put(
    indexKey(RELEASE, "US"),
    JSON.stringify({ country: "US", companies, regions, kinds }),
  );
  const manifest = {
    format: DIRECTORY_FORMAT,
    release: RELEASE,
    attribution: "Test data",
    sizes: true,
    countries: [{ code: "US", companies }],
  };
  await env.BLOBS.put(MANIFEST_KEY, JSON.stringify(manifest));
  return manifest;
}

export async function unloadDirectory(): Promise<void> {
  await env.BLOBS.delete(MANIFEST_KEY);
}
