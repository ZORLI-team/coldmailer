/**
 * A small company list (CR-195) in a stack's local R2, in the layout of
 * `@ce/core/company-directory`, as
 * `scripts/company-directory.mjs --local` puts a real one there. Every domain
 * is a reserved `.example` one; Copperleaf Digital is in the demo already.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import type { Page } from "playwright";
import type { Stack } from "./stack.ts";

const API = fileURLToPath(new URL("../../api", import.meta.url));
const RELEASE = "2026-12-16.0";
const AGENCIES = [
  ["Copperleaf Digital", "copperleafdigital.example", "ENG", "London", "2", "11-50"],
  ["Orbital PR", "orbitalpr.example", "ENG", "London", "1"],
  ["Paperplane Agency", "paperplane.example", "ENG", "Manchester", "1"],
  ["Tidewater Marketing", "tidewater.example", "SCT", "Glasgow", "3", "51-200"],
];

export function loadCompanyList(stack: Pick<Stack, "statePath">): void {
  const rows = gzipSync(AGENCIES.map((agency) => agency.join("\t")).join("\n"));
  const companies = AGENCIES.length;
  const files: [string, string | Buffer][] = [
    [`${RELEASE}/GB.bin`, rows],
    [
      `${RELEASE}/GB.json`,
      JSON.stringify({
        country: "GB",
        companies,
        regions: [
          { code: "ENG", companies: 3, towns: ["London", "Manchester"] },
          { code: "SCT", companies: 1, towns: ["Glasgow"] },
        ],
        kinds: {
          marketing_agency: {
            path: "business/marketing_agency",
            rows: companies,
            blocks: [[0, rows.length, companies, "ENG", "SCT"]],
          },
        },
      }),
    ],
    [
      "current.json",
      JSON.stringify({
        format: 1,
        release: RELEASE,
        attribution: "Overture Maps Foundation, overturemaps.org",
        sizes: true,
        countries: [{ code: "GB", companies }],
      }),
    ],
  ];
  const folder = mkdtempSync(join(tmpdir(), "ce-company-list-"));
  try {
    for (const [name, data] of files) {
      const file = join(folder, "file");
      writeFileSync(file, data);
      const where = ["--local", "--env", "dev", "--persist-to", stack.statePath];
      const key = `zorli-dev/company-directory/${name}`;
      const put = ["exec", "wrangler", "r2", "object", "put", key, "--file", file, ...where];
      const run = spawnSync("pnpm", put, { cwd: API, encoding: "utf8" });
      if (run.status !== 0)
        throw new Error(`loading the company list failed:\n${run.stdout}${run.stderr}`);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Finds the list's marketing agencies. */
export async function findAgencies(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/companies/find`);
  await page.getByRole("combobox", { name: "Kind of business" }).click();
  await page.getByPlaceholder("Search kinds of business").fill("marketer");
  await page.getByRole("option", { name: /Marketing agency/ }).click();
  await page.getByRole("button", { name: "Search the list" }).click();
  await page.getByRole("row").filter({ hasText: "Tidewater Marketing" }).waitFor();
}
