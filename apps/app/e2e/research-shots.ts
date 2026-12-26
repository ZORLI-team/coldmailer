/**
 * "Research the rest" (CR-121): the steps shared by e2e/research.e2e.ts, and
 * the screenshots, light and dark at 375, 834 and 1280 px, of the persona
 * screen's research section (docs/screenshots/persona-research/): two
 * imported companies waiting, a request running, one that finished and one
 * stopped for lack of credits. How many wait is the API's own answer; a
 * request's progress is the page's stand-in, so no research Workflow reads a
 * site. `pnpm screenshots` saves them with every screen; `node
 * e2e/research-shots.ts` (from apps/app) saves only these, with the persona
 * and campaign wizard screenshots that show the section, on a stack of its
 * own, with the demo seeded.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { openImport } from "./companies-shots.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openDemoPersona, shootPersonas } from "./personas-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import type { ShootAt } from "./shell-shots.ts";
import { startStack, type Stack } from "./stack.ts";
import { shootCampaignWizard, WIZARD_THEMES } from "./wizards-shots.ts";

export const RESEARCH_WIDTHS = [375, 834, 1280] as const;
const HEIGHT = 900;
const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));
/** Two agencies the demo does not have yet. */
export const NEW_DOMAINS = "paperplane.example\norbitalpr.example";
const AT = Date.UTC(2026, 10, 22, 9);

/** Imports the two agencies as a pasted domain list, unless the workspace has them already. */
export async function importTwoAgencies(stack: Stack, page: Page): Promise<void> {
  await openImport(stack, page);
  await page.getByRole("radio", { name: "List of domains" }).check({ force: true });
  await page.getByLabel("Domains or websites", { exact: true }).fill(NEW_DOMAINS);
  await page.getByRole("button", { name: "Check the list" }).click();
  const importButton = page.getByRole("button", { name: "Import 2 companies" });
  const summary = page.getByRole("region", { name: "What the import adds and skips" });
  await summary.waitFor();
  if (await importButton.isVisible()) {
    await importButton.click();
    await page
      .getByText("2 companies and 0 people were added and are ready for research.")
      .waitFor();
  }
}

/** The persona screen's research section. */
export const researchSection = (page: Page) =>
  page.getByRole("region", { name: "Research the rest" });

/** Opens the demo persona and waits for its research section to answer. */
export async function openResearch(stack: Stack, page: Page, text: string | RegExp) {
  await openDemoPersona(stack, page);
  await researchSection(page).getByText(text).first().waitFor();
}

type Outcome = "queued" | "running" | "researched" | "failed" | "skipped";

function item(index: number, name: string, outcome: Outcome, reason: string | null = null) {
  return {
    companyId: `co_01JD00000000000000000000${String(index + 10)}`,
    name,
    domain: `${name.toLowerCase().replace(/[^a-z]/g, "")}.example`,
    outcome,
    reason,
  };
}

/** A research request as `GET /v1/personas/{id}/research` answers it. */
export function requestAnswer(
  status: "running" | "finished" | "stopped",
  items: ReturnType<typeof item>[],
  extra: { stopReason?: string; waiting?: number } = {},
) {
  const counts = {
    queued: 0,
    running: 0,
    researched: 0,
    failed: 0,
    skipped: 0,
    waiting: 0,
    replaced: 0,
  };
  for (const each of items) counts[each.outcome] += 1;
  return {
    personaId: "",
    personaVersion: 2,
    waiting: extra.waiting ?? 0,
    waitingMore: false,
    perRequest: 100,
    batch: {
      id: "evt_01JD0000000000000000000001",
      personaVersion: 2,
      status,
      stopReason: extra.stopReason ?? null,
      requestedAt: AT,
      finishedAt: status === "running" ? null : AT,
      untilDone: false,
      startedBefore: 0,
      skippedBefore: 0,
      counts,
      items,
    },
  };
}

export const RUNNING = requestAnswer("running", [
  item(1, "Paperplane Agency", "researched"),
  item(2, "Orbital PR", "running"),
  item(3, "Brightline Media", "running"),
  item(4, "Studio Sable", "queued"),
  item(5, "Harbor Lane", "skipped", "do_not_contact"),
]);
const FINISHED = requestAnswer("finished", [
  item(1, "Paperplane Agency", "researched"),
  item(2, "Orbital PR", "researched"),
  item(3, "Brightline Media", "failed", "unreachable"),
  item(4, "Harbor Lane", "skipped", "do_not_contact"),
]);
const STOPPED = requestAnswer(
  "stopped",
  [
    item(1, "Paperplane Agency", "researched"),
    item(2, "Orbital PR", "failed", "no_credits"),
    item(3, "Brightline Media", "skipped", "no_credits"),
    item(4, "Studio Sable", "skipped", "no_credits"),
  ],
  { stopReason: "no_credits", waiting: 3 },
);

/** Answers the persona's research reads (and requests) in the browser with `answer`. */
export async function standInResearch(stack: Stack, page: Page, answer: unknown): Promise<void> {
  await page.route(`${stack.apiOrigin}/v1/personas/*/research**`, (route) =>
    route.fulfill({
      status: route.request().method() === "POST" ? 202 : 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify(answer),
    }),
  );
}

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** Saves docs/screenshots/persona-research/. */
export async function shootResearch(stack: Stack, page: Page, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await importTwoAgencies(stack, page);
  await shoot("", (shot) => openResearch(stack, shot, "2 companies wait for research"));
  await shoot("running", async (shot) => {
    await standInResearch(stack, shot, RUNNING);
    await openResearch(stack, shot, "Researching: 1 of 4 done, 2 running, 1 waiting.");
    await researchSection(shot).getByText("Which companies?").click();
    await researchSection(shot).getByRole("table").waitFor();
  });
  await shoot("finished", async (shot) => {
    await standInResearch(stack, shot, FINISHED);
    await openResearch(stack, shot, "Research finished: 2 researched, 1 could not be read.");
  });
  await shoot("no-credits", async (shot) => {
    await standInResearch(stack, shot, STOPPED);
    await openResearch(stack, shot, "Research stopped: your workspace ran out of credits.");
  });
}

/** Run on its own: a fresh stack, setup, then the persona, wizard and research screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const setup = await context.newPage();
    await finishSetup(stack, setup);
    await setup.close();
    const saved: string[] = [];
    const shootTo =
      (folder: string, widths: readonly number[]) =>
      async (state: string, open: (page: Page) => Promise<void>) => {
        mkdirSync(join(OUT, folder), { recursive: true });
        for (const theme of WIZARD_THEMES)
          for (const width of widths) {
            const page = await context.newPage();
            await page.setViewportSize({ width, height: HEIGHT });
            await page.addInitScript((choice) => {
              window.localStorage.setItem("ce-theme", choice);
            }, theme);
            await open(page);
            await page.waitForFunction(() =>
              document.getAnimations().every((animation) => animation.playState !== "running"),
            );
            const name = `${state === "" ? "" : `${state}-`}${String(width)}-${theme}.png`;
            await page.screenshot({ path: join(OUT, folder, name), fullPage: true });
            saved.push(`docs/screenshots/${folder}/${name}`);
            await page.close();
          }
      };
    seedDemoDatabase(stack);
    await shootPersonas(stack, shootTo("personas", RESEARCH_WIDTHS));
    const wizardPage = await context.newPage();
    const byWizard: ShootAt = (state, widths, open) =>
      shootTo("campaign-wizard", widths)(state, open);
    await shootCampaignWizard(stack, wizardPage, byWizard);
    await shootResearch(stack, wizardPage, shootTo("persona-research", RESEARCH_WIDTHS));
    await wizardPage.close();
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
