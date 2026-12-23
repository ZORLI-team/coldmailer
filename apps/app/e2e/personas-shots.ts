/**
 * The persona screenshots (F-034, D-024), with the demo seeded: the list;
 * "Agency finance lead" for InvoiceBot at version 3, every part with its
 * why note; its version 1, read only; a new persona, empty; and the
 * persona agent's answer with its change in the editor (T-045). The
 * agent's request is answered in the browser (no page is read and no model
 * is asked). Nothing is saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

export const AGENT_ASK = "Leave out bookkeeping firms; they run billing for other companies.";
export const AGENT_REPLY =
  "I read your site: InvoiceBot is for the company that sends the invoices. I added bookkeeping firms to Skip when; check it and save.";
export const AGENT_SKIP = "Bookkeeping or accounting firm";
/** Where the agent's reason to skip lands: after the demo persona's two. */
export const AGENT_SKIP_FIELD = "Reason to skip 3";

/**
 * Answers the persona agent's messages in the browser, as the agent would:
 * the persona as the editor sent it, with one more reason to skip, after
 * reading the product's site.
 */
export async function answerAgent(stack: Stack, page: Page): Promise<unknown[]> {
  const asked: unknown[] = [];
  await page.route(`${stack.apiOrigin}/v1/personas/*/agent/messages`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as {
      text: string;
      draft: { disqualifiers: { values: string[]; why: string | null } };
    };
    asked.push(body);
    const draft = {
      ...body.draft,
      disqualifiers: {
        values: [...body.draft.disqualifiers.values, AGENT_SKIP],
        why: "You asked to skip small teams, firms that already automate reminders, and bookkeepers who bill for others.",
      },
    };
    const at = Date.UTC(2026, 10, 16, 9);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify({
        messages: [
          { number: 1, from: "person", text: body.text, at, pages: [], changed: [] },
          {
            number: 2,
            from: "agent",
            text: AGENT_REPLY,
            at,
            pages: [{ url: "https://invoicebot.example/", title: "InvoiceBot: payment reminders" }],
            changed: ["disqualifiers"],
          },
        ],
        draft,
      }),
    });
  });
  return asked;
}

/** Asks the agent on the open persona screen, and waits for its answer in the editor. */
export async function askAgent(page: Page): Promise<void> {
  const chat = page.getByRole("region", { name: "Chat with the persona agent" });
  await chat.getByLabel("Message", { exact: true }).fill(AGENT_ASK);
  await chat.getByRole("button", { name: "Send" }).click();
  await chat.getByText(AGENT_REPLY).waitFor();
  await page
    .getByRole("form", { name: "Persona" })
    .getByRole("group", { name: "Skip when" })
    .getByLabel(AGENT_SKIP_FIELD, { exact: true })
    .waitFor();
}

export const PERSONA_TABS = ["Calibrate and research", "Who fits", "Signals", "Versions"] as const;
type PersonaTab = (typeof PERSONA_TABS)[number];

/** Opens one of the persona's tabs (CR-153) and waits until it is the open one. */
export async function openPersonaTab(page: Page, tab: PersonaTab): Promise<void> {
  const link = page
    .getByRole("navigation", { name: "Persona", exact: true })
    .getByRole("link", { name: tab });
  await link.click();
  await link.and(page.locator('[aria-current="page"]')).waitFor();
}

/** Opens the demo persona, on its calibration or on the tab named. */
export async function openDemoPersona(stack: Stack, page: Page, tab?: PersonaTab): Promise<void> {
  await page.goto(`${stack.appOrigin}/personas`);
  await page.getByRole("link", { name: "Agency finance lead", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Agency finance lead" }).waitFor();
  await page.getByRole("navigation", { name: "Persona", exact: true }).waitFor();
  if (tab === undefined) return;
  await openPersonaTab(page, tab);
  if (tab === "Who fits")
    await page
      .getByRole("form", { name: "Persona" })
      .getByRole("group", { name: "Who you write to" })
      .getByRole("combobox", { name: "Job titles" })
      .waitFor();
}

/** Saves docs/screenshots/personas/. */
export async function shootPersonas(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("list", async (page) => {
    await page.goto(`${stack.appOrigin}/personas`);
    await page.getByRole("link", { name: "Agency finance lead", exact: true }).waitFor();
  });
  await shoot("", (page) => openDemoPersona(stack, page));
  await shoot("who-fits", (page) => openDemoPersona(stack, page, "Who fits"));
  await shoot("signals", (page) => openDemoPersona(stack, page, "Signals"));
  await shoot("version-1", async (page) => {
    await openDemoPersona(stack, page, "Versions");
    await page.getByRole("combobox", { name: "Version to show" }).click();
    await page.getByRole("option", { name: "Version 1" }).click();
    await page.getByText("You are looking at version 1.").waitFor();
  });
  await shoot("new", async (page) => {
    await page.goto(`${stack.appOrigin}/personas/new`);
    await page.getByRole("form", { name: "Persona" }).waitFor();
  });
  await shoot("agent", async (page) => {
    await answerAgent(stack, page);
    await openDemoPersona(stack, page, "Who fits");
    await askAgent(page);
  });
}
