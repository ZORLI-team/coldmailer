/**
 * F-048's browser checks: in Chromium against the real API Worker and the
 * fake BuildBase, the first admin adds a webhook endpoint (a fake receiver
 * on localhost), copies its signing secret, sends a test event the receiver
 * gets signed with that secret, sees it in the delivery log and sends it
 * again with the same event id. Then makes an API key for the member role,
 * calls the API with it, and revokes it. The page passes axe at 375 and
 * 1280 px in both themes without scrolling sideways. Fake values only.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { saveAgentClient } from "./deployment-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import { signedWith, startWebhookReceiver, type WebhookReceiver } from "./webhook-receiver.ts";

let stack: Stack;
let receiver: WebhookReceiver;
let browser: Browser;
let admin: BrowserContext;

async function openScreen(page?: Page): Promise<Page> {
  const opened = page ?? (await admin.newPage());
  await opened.goto(`${stack.appOrigin}/settings/developers`);
  await opened.getByRole("heading", { level: 1, name: "Developers" }).waitFor();
  return opened;
}

beforeAll(async () => {
  stack = await startStack();
  receiver = await startWebhookReceiver();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
  await receiver.close();
});

/** The whole value of the copy field shown once, as its Copy button copies it (CR-226). */
async function shownOnce(page: Page, label: string): Promise<string> {
  const field = page.getByRole("group", { name: label, exact: true });
  return (await field.locator("code").getAttribute("title")) ?? "";
}

describe("developers in the browser", () => {
  it("AC-F048-1 AC-F048-2 an admin adds an endpoint, sends a signed test event, sees it delivered and sends it again", async () => {
    const page = await openScreen();
    await page.getByText("No endpoints yet").waitFor();
    const form = page.getByRole("form", { name: "Add an endpoint" });
    await form.getByLabel("Endpoint address", { exact: true }).fill(receiver.url);
    // CR-123 UI-22: each event reads plainly, with its id beside it.
    await form
      .locator("label")
      .filter({ hasText: "A reply was read and sorted" })
      .filter({ hasText: "triage.completed" })
      .click();
    await form.getByRole("button", { name: "Add endpoint" }).click();
    const secret = await shownOnce(page, "Signing secret");
    expect(secret).toMatch(/^whsec_/);
    await page.getByRole("button", { name: "I have saved it" }).click();
    expect(await page.content()).not.toContain(secret);

    await page.getByRole("button", { name: `Actions for ${receiver.url}` }).click();
    await page.getByRole("menuitem", { name: "Send a test event" }).click();
    const log = page.getByRole("region", { name: `Deliveries to ${receiver.url}` });
    await log.getByText("Delivered").waitFor();
    // One attempt reads "1 attempt" (T-069).
    await log.getByText("1 attempt, answered 200").waitFor();
    expect(receiver.received).toHaveLength(1);
    const [first] = receiver.received;
    if (first === undefined) throw new Error("nothing was delivered");
    expect(signedWith(first, secret)).toBe(true);
    const eventId = first.headers["zorli-event-id"] ?? "";
    expect(JSON.parse(first.body)).toMatchObject({ id: eventId, type: "webhook.test" });

    await log.getByRole("button", { name: "Send webhook.test again" }).first().click();
    await log.getByRole("row").nth(2).waitFor();
    expect(receiver.received).toHaveLength(2);
    expect(receiver.received[1]?.headers["zorli-event-id"]).toBe(eventId);
    expect(receiver.received[1]?.body).toBe(first.body);
    await page.close();
  });

  it("AC-F048-3 an admin makes a member API key, shown once; it calls the API as the member role until revoked", async () => {
    const page = await openScreen();
    const form = page.getByRole("form", { name: "Make an API key" });
    await form.getByLabel("Name", { exact: true }).fill("CRM sync");
    await form.getByRole("combobox", { name: "Role" }).click();
    await page.getByRole("option", { name: "member", exact: true }).click();
    await form.getByRole("button", { name: "Make key" }).click();
    const token = await shownOnce(page, "API key");
    expect(token).toMatch(/^cmk\.ws_/);
    await page.getByRole("button", { name: "I have saved it" }).click();
    await page.getByRole("row").filter({ hasText: "CRM sync" }).getByText("Active").waitFor();
    expect(await page.content()).not.toContain(token);

    const asKey = (path: string) =>
      fetch(`${stack.apiOrigin}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    expect((await asKey("/v1/sequences")).status).toBe(200);
    expect((await asKey("/v1/api-keys")).status).toBe(403);

    await page.getByRole("button", { name: "Revoke key CRM sync" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Revoke key" }).click();
    await page.getByRole("row").filter({ hasText: "CRM sync" }).getByText("Revoked").waitFor();
    expect((await asKey("/v1/sequences")).status).toBe(401);
    await page.close();
  });

  it("T-088 CR-111 T-095 Connect an agent shows the MCP URL, that agent sign-in is ready once an agent client is saved, and that agents never send", async () => {
    // T-095: the agent card moved from this screen to Connect an agent, which the header opens.
    const page = await openScreen();
    await page.locator(".ce-app-page-head").getByRole("link", { name: "Connect an agent" }).click();
    await page.getByRole("heading", { level: 1, name: "Connect an agent" }).waitFor();
    const address = page.getByRole("group", { name: "MCP address" });
    await address.waitFor();
    expect(await address.locator(".sr-only").textContent()).toBe(`${stack.apiOrigin}/mcp`);
    // CR-111: until an instance admin saves the BuildBase agent client, the screen says how
    // (CR-118: to the admin, without telling them to ask an admin).
    await page.getByText("Agent sign-in not ready").waitFor();
    await page
      .getByText(/No BuildBase agent client is saved\. .* Until then, agents cannot sign in\./)
      .waitFor();
    await page.getByRole("link", { name: "Open deployment" }).click();
    await page.getByRole("heading", { level: 1, name: "Deployment" }).waitFor();
    await page.getByText(`${stack.apiOrigin}/v1/mcp/token`, { exact: false }).waitFor();
    await saveAgentClient(page, "e2e-dev-agent-client", "fake-agent-secret-dev-e2e-2b6f");
    await page.goto(`${stack.appOrigin}/settings/connect-agent`);
    await page.getByText("Agent sign-in ready").waitFor();
    await page.getByText("Approving and sending a reply.").waitFor();
    // T-089: agents set up and run outreach; launching stays a person's click.
    await page.getByText(/Launching or resuming a campaign/).waitFor();
    // The URL is the endpoint itself: it answers its server card.
    const answered = await fetch(`${stack.apiOrigin}/mcp/server-card`);
    expect(answered.status).toBe(200);
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280]) {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openScreen(page);
        await page.getByRole("row").filter({ hasText: "CRM sync" }).waitFor();
        expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
        expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
        await page.close();
      }
  });
});
