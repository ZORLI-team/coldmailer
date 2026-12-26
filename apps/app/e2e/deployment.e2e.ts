/**
 * T-087's browser checks of Settings: deployment (CR-107): in Chromium
 * against the real API Worker, the fake BuildBase and a fake Cloudflare for
 * SaaS API. The first admin opens the screen from Settings and tests each
 * section on its own and all at once; changes BuildBase's details keeping
 * the saved secrets (a wrong org API token is refused by name and nothing is
 * saved), the app addresses, the webhook secret and the billing mode; and
 * runs the provisioning backfill; saves and removes the BuildBase agent
 * client AI agents sign in with (CR-111). No secret is ever shown back. The screen
 * passes axe at 375 and 1280 px in both themes without scrolling sideways.
 * Fake values only; no real BuildBase or Cloudflare is called.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import {
  openDeployment,
  saveAgentClient,
  sectionOf,
  testAll,
  testSection,
} from "./deployment-shots.ts";
import {
  FAKE_SAAS_TOKEN,
  FAKE_ZONE,
  startFakeCloudflare,
  useFakeCloudflare,
  type FakeCloudflare,
} from "./fake-cloudflare.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const NEW_WEBHOOK_SECRET = "whsec-e2e-replaced-5d2c";
const AGENT_CLIENT_ID = "e2e-agent-client";
const AGENT_CLIENT_SECRET = "fake-agent-secret-e2e-91ab";

let stack: Stack;
let cloudflare: FakeCloudflare;
let browser: Browser;
let admin: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  cloudflare = await startFakeCloudflare();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await cloudflare.close();
  await stack.close();
});

async function opened(): Promise<Page> {
  const page = await admin.newPage();
  await openDeployment(stack, page);
  return page;
}

async function connectTracking(): Promise<void> {
  useFakeCloudflare(stack, cloudflare);
  const page = await admin.newPage();
  await page.goto(`${stack.appOrigin}/settings/tracking-domains`);
  const setup = page.getByRole("form", { name: "Cloudflare for SaaS (this instance)" });
  await setup.getByLabel("Zone id", { exact: true }).fill(FAKE_ZONE.id);
  await setup.getByLabel("API token", { exact: true }).fill(FAKE_SAAS_TOKEN);
  await setup.getByRole("button", { name: "Test and save" }).click();
  await page.getByText(`Connected to the zone ${FAKE_ZONE.name}`, { exact: false }).waitFor();
  await page.close();
}

describe("Settings: deployment in the browser", () => {
  it("T-087 each section's Test button checks it live and says pass, fail or not set up", async () => {
    const page = await opened();
    expect(await testSection(page, "vault")).toContain("MASTER_KEY opens the vault.");
    expect(await testSection(page, "buildbase")).toContain(
      `BuildBase accepts the saved details at ${stack.buildbase.baseUrl}.`,
    );
    expect(await testSection(page, "origins")).toContain(
      `The API answers this app address (${stack.appOrigin}).`,
    );
    expect(await testSection(page, "webhook")).toContain(
      "signs a delivery that the webhook accepts",
    );
    expect(await testSection(page, "provisioning")).toContain(
      "The org API token reads the organisation's workspaces",
    );
    expect(await testSection(page, "tracking")).toContain("Not set up");
    expect(await testSection(page, "billing")).toContain("Billing mode reads as Self-host");
    // T-088: the MCP endpoint answers its server card and metadata, naming BuildBase.
    expect(await testSection(page, "mcp")).toContain("No BuildBase agent client is saved");
    await page.close();
  });

  it("T-087 Test all runs every check; tracking passes once Cloudflare for SaaS is connected", async () => {
    await connectTracking();
    const page = await opened();
    expect(await testAll(page)).toBe("Passed: 7. Failed: 0. Not set up: 1.");
    await sectionOf(page, "tracking")
      .getByText(`The saved Cloudflare token reads zone ${FAKE_ZONE.name}.`)
      .waitFor();
    await page.close();
  });

  it("T-087 BuildBase's details are changed keeping the saved secrets; a wrong token is refused by name", async () => {
    const page = await opened();
    const section = sectionOf(page, "buildbase");
    const { config } = stack.buildbase;
    await section
      .getByText(`Leave it empty to keep the saved one (••••${config.apiToken.slice(-4)}).`)
      .first()
      .waitFor();
    await section
      .getByLabel("Organisation API token", { exact: true })
      .fill(`${config.orgId}:wrong`);
    await section.getByRole("button", { name: "Test and save" }).click();
    await section
      .getByText("BuildBase refused this value. Copy it again from the console.")
      .waitFor();
    await section.getByLabel("Organisation API token", { exact: true }).fill("");
    await section.getByRole("button", { name: "Test and save" }).click();
    await page.getByText("BuildBase details saved.").waitFor();
    expect(await testSection(page, "buildbase")).toContain("BuildBase accepts the saved details");
    expect(await testSection(page, "provisioning")).toContain(
      "reads the organisation's workspaces",
    );
    const text = (await page.textContent("body")) ?? "";
    for (const secret of [config.clientSecret, config.apiToken]) expect(text).not.toContain(secret);
    await page.close();
  });

  it("T-087 the app addresses, the webhook secret and the billing mode are changed and tested", async () => {
    const page = await opened();
    const origins = sectionOf(page, "origins");
    await origins.getByRole("textbox", { name: "App addresses" }).fill(stack.appOrigin);
    await origins.getByRole("button", { name: "Save addresses" }).click();
    await origins.getByText("Addresses saved.").waitFor();
    expect(await testSection(page, "origins")).toContain(stack.appOrigin);

    const webhook = sectionOf(page, "webhook");
    await webhook.getByLabel("Webhook signing secret", { exact: true }).fill(NEW_WEBHOOK_SECRET);
    await webhook.getByRole("button", { name: "Save secret" }).click();
    await webhook.getByText(`Saved secret: ••••${NEW_WEBHOOK_SECRET.slice(-4)}.`).waitFor();
    expect(await testSection(page, "webhook")).toContain(`••••${NEW_WEBHOOK_SECRET.slice(-4)}`);

    const billing = sectionOf(page, "billing");
    await billing.locator("label.ce-check", { hasText: "Hosted" }).click();
    await billing.getByRole("button", { name: "Save billing mode" }).click();
    await page.getByText("Billing mode saved.").waitFor();
    expect(await testSection(page, "billing")).toContain("Hosted");
    await billing.locator("label.ce-check", { hasText: "Self-host" }).click();
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/v1/settings/billing/instance") &&
        response.request().method() === "PUT",
    );
    await billing.getByRole("button", { name: "Save billing mode" }).click();
    expect((await saved).status()).toBe(200);
    expect(await testSection(page, "billing")).toContain("Self-host");
    await page.close();
  });

  it("CR-111 the BuildBase agent client is saved with its secret only masked, tested and removed", async () => {
    const page = await opened();
    const section = sectionOf(page, "mcp");
    for (const url of ["/v1/mcp/token", "/v1/mcp/me", "/v1/mcp/revoke"])
      await section.getByText(`${stack.apiOrigin}${url}`, { exact: true }).waitFor();
    await saveAgentClient(page, AGENT_CLIENT_ID, AGENT_CLIENT_SECRET);
    await page.getByText("Agent client saved.").waitFor();
    const masked = `••••${AGENT_CLIENT_SECRET.slice(-4)}`;
    await section.getByText(`Agent client ${AGENT_CLIENT_ID}, secret ${masked}.`).waitFor();
    expect(await section.getByLabel("Agent client secret", { exact: true }).inputValue()).toBe("");
    expect(await testSection(page, "mcp")).toContain(`agent client ${AGENT_CLIENT_ID} is saved`);
    expect((await page.textContent("body")) ?? "").not.toContain(AGENT_CLIENT_SECRET);

    await section.getByRole("button", { name: "Remove agent client" }).click();
    // CR-226: it asks first.
    await page.getByRole("dialog").getByRole("button", { name: "Remove agent client" }).click();
    await page.getByText("Agent client removed.").waitFor();
    await section.getByText("No agent client is saved.", { exact: false }).waitFor();
    expect(await testSection(page, "mcp")).toContain("Not set up");
    await page.close();
  });

  it("T-087 the provisioning backfill runs and says what it did", async () => {
    const page = await opened();
    const section = sectionOf(page, "provisioning");
    await section.getByRole("button", { name: "Run provisioning backfill" }).click();
    const outcome = section.getByRole("status").or(section.getByRole("alert")).first();
    await outcome.waitFor();
    expect(await outcome.textContent()).toMatch(
      /^Backfill finished\. ?Workspaces provisioned: \d+\. Already here or archived: \d+\.$/,
    );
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
        await page.goto(`${stack.appOrigin}/settings/deployment`);
        await page.getByRole("button", { name: "Test all" }).waitFor();
        await testAll(page);
        const label = `${theme} ${String(width)}`;
        expect(await axeViolations(page), label).toEqual([]);
        expect(await scrollsSideways(page), label).toBe(false);
        await page.close();
      }
  });
});
