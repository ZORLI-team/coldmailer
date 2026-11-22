/**
 * First-run setup in the browser, as the founder walks the setup wizard
 * (T-091): the setup code from the API's logs, the vault key, BuildBase,
 * sign-in as the first admin, the webhook secret, and past the optional AI
 * agents step to the finished page. Each step is its own helper, for the
 * checks and screenshots that stop between them.
 */
import type { Page } from "playwright";
import type { Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-e2e-fake";

/** The footer's Continue. */
export async function continueSetup(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

/** Welcome, then the setup code from the logs (`code` when given), checked. */
export async function enterSetupCode(stack: Stack, page: Page, code?: string): Promise<void> {
  await page.goto(`${stack.appOrigin}/setup`);
  await page.getByRole("button", { name: "Start setup" }).click();
  await page.getByLabel("Setup code", { exact: true }).fill(code ?? (await stack.setupCode()));
  await page.getByRole("button", { name: "Check code" }).click();
}

/** The code accepted, past the vault key, to BuildBase's form. */
export async function toBuildBase(page: Page): Promise<void> {
  await page.getByText("Code accepted.").waitFor();
  await continueSetup(page);
  await page.getByText("MASTER_KEY opens the vault.").waitFor();
  await continueSetup(page);
  await page.getByRole("form", { name: "Connect BuildBase" }).waitFor();
}

/** BuildBase's details from the fake's console, tested and saved (`apiToken` to try another). */
export async function fillBuildBase(stack: Stack, page: Page, apiToken?: string): Promise<void> {
  const form = page.getByRole("form", { name: "Connect BuildBase" });
  const { buildbase } = stack;
  await form.getByRole("textbox", { name: "BuildBase API address" }).fill(buildbase.baseUrl);
  await form.getByRole("textbox", { name: "Organisation id" }).fill(buildbase.config.orgId);
  await form.getByRole("textbox", { name: "Auth client id" }).fill(buildbase.config.clientId);
  await form.getByLabel("Auth client secret", { exact: true }).fill(buildbase.config.clientSecret);
  await form
    .getByLabel("Organisation API token", { exact: true })
    .fill(apiToken ?? buildbase.config.apiToken);
  await form.getByRole("button", { name: "Test and save" }).click();
}

/** Saved: on to sign-in, signed in as the first admin, back on the webhook step. */
export async function signInAsAdmin(page: Page): Promise<void> {
  await page.getByText("BuildBase is connected.").first().waitFor();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Keep workspaces in sync" }).waitFor();
}

/** The webhook signing secret, saved. */
export async function saveWebhookSecret(page: Page, secret = WEBHOOK_SECRET): Promise<void> {
  const webhook = page.getByRole("form", { name: "Webhook signing secret" });
  await webhook.getByLabel("Webhook signing secret", { exact: true }).fill(secret);
  await webhook.getByRole("button", { name: "Save and check" }).click();
  await page.getByText(`Secret saved as ••••${secret.slice(-4)}.`).waitFor();
}

/** Past the optional AI agents step, to the finished page. */
export async function skipAgents(page: Page): Promise<void> {
  await continueSetup(page);
  await page.getByRole("heading", { level: 1, name: "Optional: let AI agents connect" }).waitFor();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("heading", { level: 1, name: "Your instance is ready" }).waitFor();
}

export async function finishSetup(
  stack: Stack,
  page: Page,
  secret: string = WEBHOOK_SECRET,
): Promise<void> {
  await enterSetupCode(stack, page);
  await toBuildBase(page);
  await fillBuildBase(stack, page);
  await signInAsAdmin(page);
  await saveWebhookSecret(page, secret);
  await skipAgents(page);
}
