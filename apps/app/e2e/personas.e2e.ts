/**
 * The persona screens in Chromium (T-044; F-034): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded
 * ("Agency finance lead" for InvoiceBot at version 3, shared), the signed-in
 * founder follows Personas to the demo persona, reads every part's why
 * note, saves an edit as version 4 and reads version 1, builds a new
 * personal persona, and chats with the persona agent and saves its draft
 * (T-045; the agent's answer is given in the browser, so no page is read
 * and no model is asked). Nothing outside localhost is reached. Every screen
 * passes axe with no sideways scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import {
  AGENT_ASK,
  AGENT_SKIP,
  AGENT_SKIP_FIELD,
  answerAgent,
  askAgent,
  openDemoPersona,
  openPersonaTab,
  PERSONA_TABS,
} from "./personas-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  await page.close();
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("the persona screens", () => {
  it("AC-F034-1 Personas opens the demo persona, every part with its why note", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Personas" })
      .click();
    await page.getByRole("heading", { level: 1, name: "Personas" }).waitFor();
    const row = page.getByRole("row").filter({ hasText: "Agency finance lead" });
    await row.getByText("Shared").waitFor();
    await row.getByRole("link", { name: "InvoiceBot" }).waitFor();
    await openDemoPersona(stack, page, "Who fits");
    const form = page.getByRole("form", { name: "Persona" });
    const skip = form.getByRole("group", { name: "Skip when" });
    expect(await skip.getByLabel("Why", { exact: true }).inputValue()).toBe(
      "You asked to skip small teams.",
    );
    // CR-153: ten parts in two tabs of one form; only the open tab's are shown.
    const whys = form
      .getByLabel("Why", { exact: true })
      .or(form.getByRole("button", { name: "Add why" })) // CR-176: an empty note is folded.
      .filter({ visible: true });
    expect(await whys.count()).toBe(5);
    await openPersonaTab(page, "Signals");
    expect(await whys.count()).toBe(6);
    await page.close();
  });

  it("AC-F034-2 an edit is saved as version 4 and version 1 stays as it was", async () => {
    const page = await founder.newPage();
    await openDemoPersona(stack, page, "Who fits");
    const titles = page
      .getByRole("form", { name: "Persona" })
      .getByRole("group", { name: "Who you write to" });
    await titles.getByRole("combobox", { name: "Job titles" }).fill("Controller");
    await titles.getByRole("option", { name: "Add “Controller”" }).click();
    await page.getByRole("button", { name: "Save version 4" }).click();
    await page.getByText("Saved version 4.").waitFor();
    await openPersonaTab(page, "Versions");
    await page.getByRole("combobox", { name: "Version to show" }).click();
    await page.getByRole("option", { name: "Version 1" }).click();
    await page.getByText("You are looking at version 1.").waitFor();
    const shown = page.getByRole("region", { name: "Who you write to" });
    await shown.getByText("Finance Manager").waitFor();
    expect(await shown.getByText("Controller").count()).toBe(0);
    expect(await page.getByRole("form", { name: "Persona" }).count()).toBe(0);
    await page.close();
  });

  it("AC-F034-4 builds a new persona, personal until its owner shares it", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/personas/new`);
    const form = page.getByRole("form", { name: "Persona" });
    await form.getByLabel("Name", { exact: true }).fill("Founder-led studios");
    const titles = form.getByRole("group", { name: "Who you write to" });
    await titles.getByRole("combobox", { name: "Job titles" }).fill("Founder");
    await page.keyboard.press("Tab"); // Keeps the title and closes the suggestions.
    await titles.getByRole("button", { name: "Add why" }).click();
    await titles
      .getByLabel("Why", { exact: true })
      .fill("In studios under 20 staff the founder bills.");
    await form.getByRole("button", { name: "Save persona" }).click();
    await page.getByRole("heading", { level: 1, name: "Founder-led studios" }).waitFor();
    await page.getByText("Only you can see this persona.").waitFor();
    await page.getByRole("button", { name: "Share with the workspace" }).click();
    await page.getByText("Shared with the workspace.").waitFor();
    await page.getByRole("button", { name: "Make it personal" }).waitFor();
    await page.close();
  });

  it("AC-F034-3 chats with the persona agent, and saves its draft as the next version", async () => {
    const page = await founder.newPage();
    const asked = await answerAgent(stack, page);
    await openDemoPersona(stack, page, "Who fits");
    const chat = page.getByRole("region", { name: "Chat with the persona agent" });
    await chat.getByText(/No messages yet/).waitFor();
    await askAgent(page);
    expect(asked).toMatchObject([
      {
        text: AGENT_ASK,
        draft: {
          name: "Agency finance lead",
          disqualifiers: {
            values: ["Fewer than 10 staff", "Already uses a payment-reminder tool"],
          },
        },
      },
    ]);
    await chat.getByText("Changed in the persona: Skip when. Check it, then save.").waitFor();
    const form = page.getByRole("form", { name: "Persona" });
    const skip = form.getByRole("group", { name: "Skip when" });
    expect(await skip.getByLabel(AGENT_SKIP_FIELD, { exact: true }).inputValue()).toBe(AGENT_SKIP);
    const save = form.getByRole("button", { name: /^Save version \d+$/ });
    const label = (await save.textContent()) ?? "";
    await save.click();
    await page.getByText(`Saved ${label.replace("Save ", "")}.`).waitFor();
    await page.reload();
    expect(
      await page
        .getByRole("form", { name: "Persona" })
        .getByRole("group", { name: "Skip when" })
        .getByLabel(AGENT_SKIP_FIELD, { exact: true })
        .inputValue(),
    ).toBe(AGENT_SKIP);
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 the persona screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/personas`);
        await page.getByRole("link", { name: "Agency finance lead", exact: true }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openDemoPersona(stack, page);
        for (const tab of PERSONA_TABS) {
          await openPersonaTab(page, tab);
          expect(await axeViolations(page), tab).toEqual([]);
          expect(await scrollsSideways(page), tab).toBe(false);
        }
        await page.goto(`${stack.appOrigin}/personas/new`);
        await page.getByRole("form", { name: "Persona" }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
