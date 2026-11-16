/**
 * The inbox flow in Chromium (T-037; F-028, F-030): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded (its
 * threads, triage labels, drafts and the messages' raw copies in R2), the
 * signed-in founder filters and searches the inbox, opens a thread, approves
 * its draft in the composer and undoes it from the toast inside the undo
 * window (nothing is sent), and sees a label picked elsewhere arrive over the
 * live socket. The screen passes axe with no sideways scroll at 375 and 1280
 * px in both themes. No mail host or model is reached.
 */
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-inbox-e2e";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;

/** Setup with the code from the logs, BuildBase's details, sign-in, and the webhook secret. */
async function finishSetup(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/setup`);
  await page.getByLabel("Setup code", { exact: true }).fill(await stack.setupCode());
  await page.getByRole("button", { name: "Continue" }).click();
  const form = page.getByRole("form", { name: "Connect BuildBase" });
  const { buildbase } = stack;
  await form.getByRole("textbox", { name: "BuildBase API address" }).fill(buildbase.baseUrl);
  await form.getByRole("textbox", { name: "Organisation id" }).fill(buildbase.config.orgId);
  await form.getByRole("textbox", { name: "Auth client id" }).fill(buildbase.config.clientId);
  await form.getByLabel("Auth client secret", { exact: true }).fill(buildbase.config.clientSecret);
  await form.getByLabel("Organisation API token", { exact: true }).fill(buildbase.config.apiToken);
  await form.getByRole("button", { name: "Test and save" }).click();
  await page.getByText("BuildBase is connected.").waitFor();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Setup is complete.").waitFor();
  const webhook = page.getByRole("form", { name: "Add BuildBase's webhook secret" });
  await webhook.getByLabel("Webhook signing secret", { exact: true }).fill(WEBHOOK_SECRET);
  await webhook.getByRole("button", { name: "Save secret" }).click();
  await page.getByText("Webhook secret saved.").waitFor();
}

function founderWorkspace(): string {
  const workspace = [...stack.buildbase.state.workspaces.values()].find(
    (each) => each.name === "Founder workspace",
  );
  if (workspace === undefined) throw new Error("the demo has no founder workspace");
  return workspace._id;
}

function conversations(page: Page) {
  return page.getByRole("region", { name: "Conversations" });
}

function row(page: Page, text: string) {
  return conversations(page).getByRole("link").filter({ hasText: text });
}

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(page);
  await page.close();
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("the inbox", () => {
  it("AC-F028-1 AC-F028-2 AC-F028-3 lists the demo's threads with counts, filters them and searches them", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
    const pills = page.getByRole("group", { name: "Show" });
    await pills.getByRole("button", { name: "Needs reply 4" }).waitFor();
    await row(page, "priya@copperleafdigital.example").waitFor();
    expect(await conversations(page).getByRole("link").count()).toBe(4);
    await pills.getByRole("button", { name: "Out of office 1" }).click();
    await row(page, "maya@").waitFor();
    expect(await conversations(page).getByRole("link").count()).toBe(1);
    const search = page.getByRole("search", { name: "Search conversations" });
    await search.getByRole("searchbox").fill("Xero");
    await search.getByRole("searchbox").press("Enter");
    await row(page, "daniel@").waitFor();
    expect(await conversations(page).getByRole("link").count()).toBe(1);
    await row(page, "daniel@").click();
    const thread = page.getByRole("region", { name: "Conversation: Reminders for 120+ retainers" });
    await thread.getByText("Does it work with Xero, or only QuickBooks?").waitFor();
    await thread.getByText("Needs your input.").waitFor();
    await page.close();
  });

  it("AC-F030-2 approves a draft in the composer, and Undo in the toast returns it to Needs approval", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await row(page, "priya@copperleafdigital.example").click();
    const thread = page.getByRole("region", {
      name: "Conversation: Chasing 40+ retainer invoices each month",
    });
    await thread.getByText(/This is timely/).waitFor();
    const reply = page.getByRole("form", { name: "Reply" });
    await reply.getByText("Reply from founder@example.com").waitFor();
    await reply.getByRole("button", { name: "Approve and send" }).click();
    const toast = page
      .locator("[data-sonner-toast]")
      .filter({ hasText: /^Approved\. It sends in \d+ seconds\./ });
    await toast.waitFor();
    const seconds = Number(/in (\d+) seconds/.exec((await toast.textContent()) ?? "")?.[1]);
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(UNDO_WINDOW_SECONDS);
    const held = page.getByRole("region", { name: "Reply" });
    await held.getByText("Approved.").waitFor();
    await toast.getByRole("button", { name: "Undo" }).click();
    await page.getByText("Undone. The reply is back in Needs approval.").waitFor();
    await reply.getByRole("button", { name: "Approve and send" }).waitFor();
    await page.close();
  });

  it("AC-F028-4 a label picked elsewhere reaches the open inbox over the live socket", async () => {
    const page = await founder.newPage();
    const ticket = page.waitForResponse((response) => response.url().endsWith("/v1/live/tickets"));
    await page.goto(`${stack.appOrigin}/inbox?filter=all`);
    const tom = row(page, "tom@");
    await tom.getByText("Not now").waitFor();
    // Let the socket open before the change is made.
    expect((await ticket).status()).toBe(200);
    const threads = (await (
      await founder.request.get(`${stack.apiOrigin}/v1/threads?filter=not_now`, {
        headers: { "X-Workspace-Id": founderWorkspace(), Origin: stack.appOrigin },
      })
    ).json()) as { items: { id: string }[] };
    const [target] = threads.items;
    if (target === undefined) throw new Error("the demo has no Not now thread");
    const picked = await founder.request.put(`${stack.apiOrigin}/v1/threads/${target.id}/intent`, {
      headers: { "X-Workspace-Id": founderWorkspace(), Origin: stack.appOrigin },
      data: { intent: "meeting_request" },
    });
    expect(picked.status()).toBe(200);
    await tom.getByText("Meeting request").waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 an open thread passes axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/inbox`);
        await row(page, "priya@copperleafdigital.example").click();
        await page.getByRole("form", { name: "Reply" }).waitFor();
        await page.getByText(/This is timely/).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
