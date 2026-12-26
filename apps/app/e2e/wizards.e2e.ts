/**
 * The two wizards in Chromium (T-093, CR-114): against the real API Worker,
 * the App Worker and the fake BuildBase. Connect a mailbox: a Google app is
 * added in Settings, a one-time sign-in link waits until the mailbox is
 * there (the demo seeded stands in for the owner signing in elsewhere), the
 * in-browser sign-in comes back to the last step (the provider's page is
 * stood in by a redirect to the app, as the callback answers), and the SMTP
 * and IMAP form shows the API's refusal. New campaign: from the demo's offer,
 * persona and sequence to a saved draft that resumes from the server after a
 * reload, its mailboxes and footer, and a review whose Launch stays off
 * while a check fails; the draft's own screen continues it. Every step of
 * both passes axe with no sideways scroll and 44 px targets at 375, 834 and
 * 1280 px in both themes. Nothing outside localhost is reached and nothing
 * is sent.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup } from "./setup-flow.ts";
import { touchBelowDesktop } from "./targets.ts";
import { startStack, type Stack } from "./stack.ts";
import {
  DEMO_MAILBOX,
  fillPool,
  makeDraft,
  onStep,
  POSTAL_ADDRESS,
  radio,
  smallTargets,
  TITLES,
  WIZARD_THEMES,
  WIZARD_WIDTHS,
} from "./wizards-shots.ts";

const GOOGLE_SECRET = "GOCSPX-fake-wizards-e2e-5c3d";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;
let draftId = "";
let mailboxId = "";

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

/** Adds a Google provider app in Settings, as an admin does (F-017). */
async function addGoogleApp(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings/provider-apps`);
  await page.getByRole("button", { name: "Add a provider app" }).click();
  const sheet = page.getByRole("dialog", { name: "Add a provider app" });
  await sheet.getByLabel("Name", { exact: true }).fill("Brightside Google");
  await sheet
    .getByLabel("Client id", { exact: true })
    .fill("brightside.apps.googleusercontent.com");
  await sheet.getByLabel("Client secret", { exact: true }).fill(GOOGLE_SECRET);
  await sheet.getByRole("button", { name: "Add app" }).click();
  await sheet.waitFor({ state: "detached" });
}

/**
 * A page signed in on its own: the API limits how many requests a session
 * makes in a minute, and these checks open more pages than one session may.
 */
async function themed(width: number, theme: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${stack.appOrigin}/campaigns/new`);
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await onStep(page, TITLES.offer);
  await page.setViewportSize({ width, height: 900 });
  await touchBelowDesktop(page, width);
  await page.addInitScript((choice) => {
    window.localStorage.setItem("ce-theme", choice);
  }, theme);
  return page;
}

async function checkPage(page: Page, name: string): Promise<void> {
  expect(await axeViolations(page), name).toEqual([]);
  expect(await scrollsSideways(page), name).toBe(false);
  expect(await smallTargets(page), name).toEqual([]);
  // CR-123 UI-8: the footer's buttons share one row at every width.
  const tops = await page
    .locator(".ce-wz__foot .ce-btn")
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
  expect(new Set(tops).size, name).toBeLessThanOrEqual(1);
}

describe("connect a mailbox", () => {
  it("AC-F018-1 T-093 a copied sign-in link waits for the mailbox, and signing in here comes back to the last step", async () => {
    await founder.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: stack.appOrigin,
    });
    const page = await founder.newPage();
    await addGoogleApp(page);
    await page.goto(`${stack.appOrigin}/mailboxes/connect`);
    await onStep(page, TITLES.provider);
    await page.getByText("No mailbox is connected yet.", { exact: false }).waitFor();
    await radio(page, "Google Workspace or Gmail");
    await page.getByRole("button", { name: "Continue" }).click();
    await onStep(page, TITLES.signin);
    expect(new URL(page.url()).searchParams.get("provider")).toBe("google");

    await page.getByRole("button", { name: "Copy sign-in link" }).click();
    const link = page.getByRole("textbox", { name: "Sign-in link" });
    expect(new URL(await link.inputValue()).searchParams.get("code_challenge_method")).toBe("S256");
    await page.getByText("Waiting for Google.", { exact: false }).waitFor();
    // The mailbox owner signs in elsewhere: the demo's mailboxes stand in for theirs.
    seedDemoDatabase(stack);
    await page.getByRole("button", { name: "Check now" }).click();
    await page.getByRole("heading", { level: 1, name: / is connected$/ }).waitFor();
    const connected = new URL(page.url()).searchParams.get("connected") ?? "";
    expect(connected).toMatch(/^mbx_/);
    mailboxId = connected;
    await page.getByText("A new mailbox warms up", { exact: false }).waitFor();

    // In this browser: the provider's page answers with the callback's redirect back here.
    await page.route("https://accounts.google.com/**", (route) =>
      route.fulfill({
        status: 302,
        headers: { location: `${stack.appOrigin}/mailboxes/connect?connected=${connected}` },
      }),
    );
    await page.goto(`${stack.appOrigin}/mailboxes/connect?provider=google`);
    await onStep(page, TITLES.signin);
    await page.getByRole("button", { name: "Connect with Google" }).click();
    await page.waitForURL(/\/mailboxes\/connect\?connected=mbx_/);
    await page.getByRole("heading", { level: 1, name: / is connected$/ }).waitFor();
    const steps = page.getByRole("navigation", { name: "Steps" });
    await steps.getByRole("button", { name: "Provider, done" }).waitFor();
    await page.close();
  });

  it("AC-F018-3 T-093 the SMTP and IMAP form says what the API refused, and saves nothing", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/mailboxes/connect`);
    await onStep(page, TITLES.provider);
    await radio(page, "Any mailbox with SMTP and IMAP");
    await page.getByRole("button", { name: "Continue" }).click();
    await onStep(page, TITLES.smtp);
    const form = page.getByRole("form", { name: "Connect with SMTP and IMAP" });
    await form.getByLabel("Email address", { exact: true }).fill("ops@example.com");
    await form.getByLabel("App password", { exact: true }).fill("fake-app-password");
    await form.getByLabel("SMTP server", { exact: true }).fill("smtp.invalid");
    await form.getByLabel("IMAP server", { exact: true }).fill("imap.invalid");
    await page.getByRole("button", { name: "Test and connect" }).click();
    await form.getByRole("alert").waitFor({ timeout: 60_000 });
    // The password stays in its password field: never shown as text.
    expect(await page.evaluate(() => document.body.innerText)).not.toContain("fake-app-password");
    await onStep(page, TITLES.smtp);
    await page.close();
  });
});

describe("new campaign", () => {
  it("AC-F042-1 T-093 a draft is made step by step, resumes from the server after a reload, and launching waits for a person", async () => {
    seedDemoDatabase(stack);
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/campaigns/new`);
    await onStep(page, TITLES.offer);
    await radio(page, "InvoiceBot");
    await page.getByRole("button", { name: "Continue to persona" }).click();
    await onStep(page, TITLES.persona);
    // The offer picked is in the address: a reload keeps it.
    await page.reload();
    await onStep(page, TITLES.persona);
    await page.close();

    const wizard = await founder.newPage();
    draftId = await makeDraft(stack, wizard, "Agency founders");
    expect(draftId).toMatch(/^cmp_/);
    // A reload of the bare draft lands on its first step not done, from the server.
    await wizard.goto(`${stack.appOrigin}/campaigns/new?draft=${draftId}`);
    await onStep(wizard, TITLES.mailboxes);
    await fillPool(wizard);
    await wizard.getByText(/companies are ready to be scored and reviewed/).waitFor();
    await wizard.getByRole("button", { name: "Continue to review" }).click();
    await onStep(wizard, TITLES.review);
    const review = wizard.getByRole("list", { name: "The campaign" });
    await review.getByText("Agency founders", { exact: true }).waitFor();
    await review.getByText(DEMO_MAILBOX, { exact: true }).waitFor();
    await review.getByText(POSTAL_ADDRESS, { exact: true }).waitFor();
    // The demo's sending domain lacks DMARC: Launch stays off and the check says why.
    await wizard.getByText("Fix these before it can launch or resume.").waitFor();
    expect(await wizard.getByRole("button", { name: "Launch campaign" }).isDisabled()).toBe(true);

    await wizard.getByRole("link", { name: "Save and finish later" }).click();
    await wizard.getByRole("heading", { level: 1, name: "Agency founders" }).waitFor();
    await wizard.getByText("Draft", { exact: true }).first().waitFor();
    await wizard.getByRole("link", { name: "Continue setting up" }).click();
    await onStep(wizard, TITLES.review);
    await wizard.close();
  });

  it("T-093 a done step opens again and keeps what the draft has", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/campaigns/new?draft=${draftId}`);
    await onStep(page, TITLES.review);
    await page
      .getByRole("navigation", { name: "Steps" })
      .getByRole("button", { name: "Mailboxes, done" })
      .click();
    await onStep(page, TITLES.mailboxes);
    expect(await page.getByRole("checkbox", { name: DEMO_MAILBOX, exact: true }).isChecked()).toBe(
      true,
    );
    expect(await page.getByRole("textbox", { name: "Postal address" }).inputValue()).toBe(
      POSTAL_ADDRESS,
    );
    await page.close();
  });

  for (const theme of WIZARD_THEMES)
    for (const width of WIZARD_WIDTHS)
      it(`CL-UI-05 CL-UI-06 T-093 every step of both wizards passes axe with no sideways scroll and 44 px targets at ${String(width)}px (${theme})`, async () => {
        const page = await themed(width, theme);
        const campaign = (step: string) =>
          `${stack.appOrigin}/campaigns/new?draft=${draftId}&step=${step}`;
        await page.goto(`${stack.appOrigin}/campaigns/new`);
        await onStep(page, TITLES.offer);
        await checkPage(page, "offer");
        for (const step of ["persona", "sequence", "mailboxes", "companies", "review"] as const) {
          await page.goto(campaign(step));
          await onStep(page, TITLES[step]);
          await checkPage(page, step);
        }
        if (width < 1200) {
          await page.getByRole("button", { name: "Help for this step" }).click();
          await page.getByRole("dialog", { name: "Help" }).getByText("About this step").waitFor();
          await checkPage(page, "help");
        }
        const connect = `${stack.appOrigin}/mailboxes/connect`;
        for (const [query, title] of [
          ["", TITLES.provider],
          ["?provider=google", TITLES.signin],
          ["?provider=smtp", TITLES.smtp],
          [`?connected=${mailboxId}`, / is connected$/],
        ] as const) {
          await page.goto(`${connect}${query}`);
          await onStep(page, title);
          await checkPage(page, String(title));
        }
        await page.context().close();
      });
});
