/**
 * The goal and win screenshots (CR-255), with the demo seeded: Settings:
 * Goals with one of the workspace's own, that goal open, what came of it on
 * Copperleaf Digital's page and the dialog that records a win, and the
 * results that count it. The goal and the wins are made over the API first.
 */
import type { BrowserContext, Page } from "playwright";
import { openCopperleaf } from "./companies-shots.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openResults } from "./results-shots.ts";
import type { Stack } from "./stack.ts";
import { apiCaller, type Call, type Json } from "./tasks-shots.ts";

type Shoot = (
  screen: "settings" | "companies" | "results",
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;

const PODCAST = {
  name: "Podcast guest",
  sells: false,
  want: "them to have us as a guest on their podcast",
  lookFor: "a podcast about running an agency that takes guests, and who books them",
  wins: [
    { key: "booked", name: "Recording booked", check: null, checkEveryDays: null },
    {
      key: "live",
      name: "The episode is out",
      check: "Open the podcast's page. It is true when an episode names us.",
      checkEveryDays: 14,
    },
  ],
  keeps: [
    {
      key: "show_page",
      title: "Podcast page",
      description: "The page of their podcast. Name the show when you write to them.",
      appliesTo: "company",
      valueType: "link",
    },
  ],
};

export async function seedGoals(call: Call): Promise<void> {
  await call("PUT", "/v1/goals/podcast_guest", PODCAST);
  const { items } = (await call("GET", "/v1/companies?q=copperleaf")) as { items: Json[] };
  const { people } = (await call("GET", `/v1/companies/${String(items[0]?.["id"])}`)) as {
    people: Json[];
  };
  await call("POST", "/v1/wins", {
    contactId: people[0]?.["id"],
    goal: "partner",
    win: "agreed",
    note: "Agreed on our call. They add us to their partner page this month.",
  });
}

export async function openGoals(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings/goals`);
  await page.getByRole("list", { name: "Goals in use" }).waitFor();
  await page.getByRole("link", { name: "New goal" }).waitFor();
}

export async function openPodcastGoal(stack: Stack, page: Page): Promise<void> {
  await openGoals(stack, page);
  await page.getByRole("link", { name: "Edit Podcast guest" }).click();
  await page.getByRole("form", { name: "Save" }).waitFor();
}

export async function openWins(stack: Stack, page: Page): Promise<void> {
  await openCopperleaf(stack, page);
  await page
    .getByRole("list", { name: "What came of it at this company" })
    .getByText("Agreed to partner")
    .waitFor();
}

/** Saves the goal and win states of settings, companies and results. */
export async function shootGoals(
  stack: Stack,
  context: BrowserContext,
  shoot: Shoot,
): Promise<void> {
  seedDemoDatabase(stack);
  await seedGoals(await apiCaller(stack, context));
  await shoot("settings", "goals", (page) => openGoals(stack, page));
  await shoot("settings", "goal", (page) => openPodcastGoal(stack, page));
  await shoot("companies", "company-wins", (page) => openWins(stack, page));
  await shoot("companies", "company-win", async (page) => {
    await openWins(stack, page);
    await page.getByRole("button", { name: "Record a win" }).click();
    const dialog = page.getByRole("dialog", { name: "Record a win" });
    await dialog.getByRole("combobox", { name: "Goal" }).click();
    await page.getByRole("option", { name: "Mention or link" }).click();
    await dialog.getByRole("combobox", { name: "What happened" }).click();
    await page.getByRole("option", { name: "The mention is live" }).click();
    await dialog.getByLabel("Not true yet: have an agent look for it").waitFor();
  });
  // The demo keeps counts of its emails, not the emails a win is credited to, so the answer gets one.
  await shoot("results", "wins", async (page) => {
    await page.route(/\/v1\/results(\?|$)/, async (route) => {
      const response = await route.fetch();
      const answer = (await response.json()) as { totals: Json; byPersona: Json[] };
      const json = {
        ...answer,
        totals: { ...answer.totals, wins: 3 },
        byPersona: answer.byPersona.map((group) => ({ ...group, wins: 3 })),
        byWin: [
          {
            goal: "partner",
            goalName: "Partnership",
            win: "agreed",
            label: "Agreed to partner",
            count: 3,
          },
          {
            goal: "partner",
            goalName: "Partnership",
            win: "listed",
            label: "They list us",
            count: 1,
          },
        ],
      };
      return route.fulfill({ response, json });
    });
    await openResults(stack, page);
    await page
      .getByRole("table", { name: "How many people did what your goals ask for" })
      .waitFor();
  });
}
