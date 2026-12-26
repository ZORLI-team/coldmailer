/**
 * Tasks in Chromium (CR-185), against the real API Worker: a person adds a
 * task, an agent takes it and hands in its result, the person asks for a
 * change, another agent takes it with that note and the person approves it;
 * an agent's question is answered; and pausing everything on a phone stops
 * new tasks being given out. Every screen passes axe with no sideways
 * scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import {
  apiCaller,
  IMPROVE_TASK,
  openAgents,
  openDemoRule,
  openLookUpType,
  openRules,
  openSizeTask,
  openSuggestion,
  openTasks,
  openTypes,
  SAMPLE_TASK,
  seedSuggestion,
  seedTasks,
  take,
  work,
  type Call,
} from "./tasks-shots.ts";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;
let call: Call;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  await page.close();
  call = await apiCaller(stack, founder);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

const TITLE = "Find their newest office";

const answer = (value: string) => ({
  name: "answer",
  value,
  source_url: "https://northwind.example/offices",
  quote: "Now open in Porto",
});

describe("tasks", () => {
  it("CR-185 a task goes from a person to an agent, back with a note, to another agent and is approved", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    const menu = page.getByRole("navigation", { name: "Main" });
    await menu.getByRole("link", { name: "Tasks" }).click();
    await page.getByRole("heading", { level: 2, name: "Nothing needs you" }).waitFor();
    await page.getByRole("button", { name: "Add a task" }).click();
    const form = page.getByRole("form", { name: "Add a task" });
    await form.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option", { name: "Look something up" }).click();
    await form.getByLabel("Title").fill(TITLE);
    await form.locator("label.ce-check", { hasText: "A prospect will see" }).click();
    await form.getByRole("button", { name: "Add the task" }).click();
    await page.getByText("Added. The next free agent takes it.").waitFor();

    const first = await take(call, "First agent");
    expect(first.title).toBe(TITLE);
    const { agent, attempt, taskId } = first;
    await work(call, `/v1/tasks/${taskId}/result`, {
      agent,
      attempt,
      fields: [answer("Porto")],
      finish: true,
    });

    await page.goto(`${stack.appOrigin}/tasks?task=${taskId}`);
    const sheet = page.getByRole("dialog", { name: TITLE });
    await sheet.getByText("Now open in Porto").waitFor();
    // The page does not exist, so the person is told that nobody checked the quote.
    await sheet.getByText(/Not checked: the page could not be opened/).waitFor();
    await sheet.getByRole("button", { name: "Ask for changes" }).click();
    await sheet.getByLabel("What should change?").fill("Say since when.");
    await sheet.getByRole("button", { name: "Ask for changes" }).click();
    await page.getByText(/Sent back with your note/).waitFor();

    const second = await take(call, "Second agent");
    expect(second.taskId).toBe(taskId);
    await work(call, `/v1/tasks/${taskId}/result`, {
      agent: second.agent,
      attempt: second.attempt,
      fields: [answer("Porto, since May")],
      finish: true,
    });
    await page.goto(`${stack.appOrigin}/tasks?task=${taskId}`);
    await sheet.getByText("Porto, since May").waitFor();
    await sheet.getByRole("button", { name: /^Approve( and open next)?$/ }).click();
    await page.getByText("Approved.").waitFor();
    await sheet.waitFor({ state: "detached" });
    await page.getByRole("button", { name: /^Done/ }).click();
    await page.getByRole("link", { name: new RegExp(TITLE) }).waitFor();
    await page.close();
  });

  it("CR-185 a person reads a suggested change to a type, approves it, and can go back", async () => {
    const taskId = await seedSuggestion(call);
    for (const width of [375, 1280]) {
      const small = await founder.newPage();
      await small.setViewportSize({ width, height: 900 });
      await openSuggestion(stack, small, taskId);
      expect(await axeViolations(small)).toEqual([]);
      expect(await scrollsSideways(small)).toBe(false);
      await small.close();
    }
    const page = await founder.newPage();
    await openSuggestion(stack, page, taskId);
    const sheet = page.getByRole("dialog", { name: IMPROVE_TASK });
    const guide = sheet.getByRole("region", { name: "Steps", exact: true });
    await guide.getByText("When you count places, name each city.").waitFor();
    await sheet.getByText("At most 60 words").waitFor();
    await sheet.getByRole("button", { name: /^Approve( and open next)?$/ }).click();
    await page.getByText("Approved.").waitFor();

    await openLookUpType(stack, page);
    const steps = page.getByRole("textbox", { name: "Steps the agent follows" });
    expect(await steps.inputValue()).toContain("name each city");
    await page.getByRole("button", { name: "Use again: version 1" }).click();
    await page.getByText("Version 1 is in use again, as a new version.").waitFor();
    expect(await steps.inputValue()).not.toContain("name each city");
    await page.close();
  });

  it("CR-185 on a phone a person answers an agent and pauses all agents", async () => {
    await seedTasks(call);
    const page = await founder.newPage();
    await page.setViewportSize({ width: 375, height: 800 });
    await openTasks(stack, page);
    await page.getByRole("link", { name: new RegExp(SAMPLE_TASK) }).click();
    const sheet = page.getByRole("dialog", { name: SAMPLE_TASK });
    await sheet.getByRole("button", { name: "Answer the agent" }).click();
    await sheet.getByLabel("What should the agent know?").fill("The blue one.");
    await sheet.getByRole("button", { name: "Answer the agent" }).click();
    await page.getByText(/Back in the list/).waitFor();
    await sheet.waitFor({ state: "detached" });
    // The next task that needs a person took its place (CR-237).
    const next = page.getByRole("dialog");
    await next.getByRole("button", { name: "Close" }).click();
    await next.waitFor({ state: "detached" });

    await page.getByRole("link", { name: "Agents", exact: true }).click();
    await page.getByRole("button", { name: "Pause all agents" }).click();
    const asks = page.getByRole("dialog", { name: "Pause all agents?" });
    await asks.getByRole("button", { name: "Pause all agents" }).click();
    await page.getByRole("button", { name: "Let agents work again" }).waitFor();
    const refused = await call("POST", "/v1/tasks/next", { request_id: "while-paused" });
    expect(refused).toMatchObject({ ok: false });
    expect(String(refused["code"])).toMatch(/paused/);
    await page.getByRole("button", { name: "Let agents work again" }).click();
    await page
      .getByRole("dialog", { name: "Let agents work again?" })
      .getByRole("button", { name: "Let agents work again" })
      .click();
    await page.getByRole("button", { name: "Pause all agents" }).waitFor();
    await page.close();
  });

  it("CR-186 agents do the replies from the start, and the types they use can be edited", async () => {
    const page = await founder.newPage();
    await openTypes(stack, page);
    for (const type of ["Read a reply", "Answer a reply"]) {
      const works = page.getByRole("switch", { name: `On: ${type}` });
      await works.waitFor();
      expect(await works.getAttribute("aria-checked"), type).toBe("true");
    }
    // Its own fields stay; what the workspace adds may go.
    await page.getByRole("link", { name: "Edit Read a reply" }).click();
    const label = page.getByRole("group", { name: "Field 1: Label" });
    await label.getByText(/keeps its kind and choices/).waitFor();
    expect(await label.getByRole("button", { name: /Remove/ }).count()).toBe(0);
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });

  it("CR-185 a person writes a rule in two steps, and the short reply for late answers", async () => {
    const page = await founder.newPage();
    await openRules(stack, page);
    await page.getByRole("link", { name: "Add a rule" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Prepare and check");
    await page.getByRole("combobox", { name: "What starts it" }).click();
    await page.getByRole("option", { name: "A meeting is booked" }).click();
    const step = (number: number) =>
      page.getByRole("group", { name: new RegExp(`^Step ${String(number)}`) });
    const write = async (number: number, title: string) => {
      await step(number).getByRole("combobox", { name: "Task type" }).click();
      await page.getByRole("option", { name: "Look something up" }).click();
      await step(number).getByRole("textbox", { name: "Title" }).fill(title);
    };
    await write(1, "Prepare for {company}");
    await page.getByRole("button", { name: "Add a step" }).click();
    await write(2, "Check the notes");
    // The label takes the click, as it does for a person.
    await step(2).locator("label", { hasText: "Step 1: Prepare for {company}" }).click();
    await page.getByRole("button", { name: "Add the rule" }).click();
    await page.getByText("When a meeting is booked. Adds 2 tasks.").waitFor();
    await page.getByRole("link", { name: "Edit Prepare and check" }).click();
    const waits = step(2).getByRole("checkbox", { name: "Step 1: Prepare for {company}" });
    await waits.waitFor();
    expect(await waits.getAttribute("aria-checked")).toBe("true");

    // Replies are the agents' from the start (CR-186).
    await openTypes(stack, page);
    const holding = page.getByRole("textbox", { name: "Short reply when an answer takes long" });
    await holding.fill("Thank you. The full answer follows soon.");
    await page.getByRole("button", { name: "Save the short reply" }).click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    await page.reload();
    expect(await holding.inputValue()).toBe("Thank you. The full answer follows soon.");
    await page.close();
  });

  const SCREENS: readonly ((page: Page) => Promise<void>)[] = [
    (page) => openTasks(stack, page),
    (page) => openSizeTask(stack, page),
    (page) => openAgents(stack, page),
    (page) => openTypes(stack, page),
    (page) => openLookUpType(stack, page),
    (page) => openRules(stack, page),
    (page) => openDemoRule(stack, page),
    async (page) => {
      // CR-206: the same tasks as a board.
      await page.goto(`${stack.appOrigin}/tasks?view=board`);
      await page.getByRole("region", { name: "Needs you" }).getByRole("link").first().waitFor();
    },
  ];
  for (const width of [375, 1280])
    for (const theme of ["light", "dark"])
      it(`CR-185 the task screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        for (const open of SCREENS) {
          await open(page);
          expect(await axeViolations(page)).toEqual([]);
          expect(await scrollsSideways(page)).toBe(false);
        }
        await page.close();
      });
});
