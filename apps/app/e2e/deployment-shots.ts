/**
 * The Settings: deployment screenshots (T-087, D-024): every setup section
 * as loaded (``), and after "Test all" with each section's result shown
 * (`tested`), and the AI agents section with a BuildBase agent client saved
 * (`agent-client`, CR-111). Also the helpers the browser checks share. Against the browser
 * checks' stack: the real API Worker and the fake BuildBase; fake values only.
 * `pnpm screenshots` takes these before Settings: tracking domains, whose fake
 * Cloudflare stops once its own screenshots are taken.
 */
import type { Locator, Page } from "playwright";
import type { Stack } from "./stack.ts";

type ByScreen = (
  screen: string,
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;
type OpenPage = () => Promise<Page>;

const SHOTS_AGENT_SECRET = "fake-agent-secret-shots-5e0d";

/** The sections, by heading, and the name their Test button carries. */
export const SECTIONS = {
  vault: { heading: "Vault key", test: "Test Vault key" },
  buildbase: { heading: "Web app sign-in (BuildBase)", test: "Test Web app sign-in (BuildBase)" },
  origins: { heading: "App addresses", test: "Test App addresses" },
  webhook: { heading: "Webhook signing secret", test: "Test Webhook signing secret" },
  provisioning: { heading: "Workspace provisioning", test: "Test Organisation API token" },
  gateway: { heading: "AI Gateway", test: "Test AI Gateway" },
  tracking: { heading: "Tracking domains", test: "Test Tracking domains" },
  billing: { heading: "Billing", test: "Test Billing" },
  mcp: {
    heading: "AI agents (MCP): BuildBase agent client",
    test: "Test AI agents (MCP): BuildBase agent client",
  },
} as const;
export type SectionName = keyof typeof SECTIONS;

/** Opens Settings: deployment from the settings page, by its link. */
export async function openDeployment(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings`);
  await page.getByRole("link", { name: "Open deployment" }).click();
  await page.getByRole("heading", { level: 1, name: "Deployment" }).waitFor();
  await page.getByRole("button", { name: "Test all" }).waitFor();
}

export function sectionOf(page: Page, name: SectionName): Locator {
  return page.getByRole("region", { name: SECTIONS[name].heading });
}

/** Clicks a section's Test button and answers what its result says. */
export async function testSection(page: Page, name: SectionName): Promise<string> {
  const section = sectionOf(page, name);
  await section.getByRole("button", { name: SECTIONS[name].test }).click();
  const line = section.locator(".ce-deployment__check");
  const outcome = line.getByRole("status").or(line.getByRole("alert"));
  await outcome.waitFor();
  return (await outcome.textContent()) ?? "";
}

/** Saves a BuildBase agent client on the open deployment screen (CR-111). */
export async function saveAgentClient(page: Page, clientId: string, secret: string): Promise<void> {
  const section = sectionOf(page, "mcp");
  await section.getByLabel("Agent client ID", { exact: true }).fill(clientId);
  await section.getByLabel("Agent client secret", { exact: true }).fill(secret);
  await section.getByRole("button", { name: "Save agent client" }).click();
  await section.getByText(`Agent client ${clientId}, secret`, { exact: false }).waitFor();
}

/** Clicks "Test all" and waits for the count of results. */
export async function testAll(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Test all" }).click();
  const summary = page.getByText(/^Passed: \d+\. Failed: \d+\. Not set up: \d+\.$/);
  await summary.waitFor();
  return (await summary.textContent()) ?? "";
}

/** Saves docs/screenshots/deployment/. */
export async function shootDeployment(
  stack: Stack,
  _newPage: OpenPage,
  byScreen: ByScreen,
): Promise<void> {
  await byScreen("deployment", "", (page) => openDeployment(stack, page));
  await byScreen("deployment", "tested", async (page) => {
    await openDeployment(stack, page);
    await testAll(page);
  });
  // CR-111: the AI agents section with a BuildBase agent client saved, tested.
  await byScreen("deployment", "agent-client", async (page) => {
    await openDeployment(stack, page);
    const section = sectionOf(page, "mcp");
    if ((await section.getByText("No agent client is saved.", { exact: false }).count()) > 0)
      await saveAgentClient(page, "shots-agent-client", SHOTS_AGENT_SECRET);
    await testSection(page, "mcp");
    await section.scrollIntoViewIfNeeded();
  });
}
