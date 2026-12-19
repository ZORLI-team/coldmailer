/**
 * The two wizards in Chromium (T-093, CR-114, D-024): the steps shared by
 * e2e/wizards.e2e.ts, and the screenshots, light and dark at 375, 834 and
 * 1280 px, of every step of the new campaign wizard (docs/screenshots/
 * campaign-wizard/) and of connect a mailbox (docs/screenshots/
 * mailbox-connect/). `pnpm screenshots` saves them with every screen;
 * `node e2e/wizards-shots.ts` (from apps/app) saves only these, on a stack
 * of its own. The demo is seeded; for connect a mailbox's sign-in, the
 * provider app list and the sign-in link are the page's own stand-ins, so
 * no provider is reached.
 */
import { TARGETS } from "./targets.ts";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup } from "./setup-flow.ts";
import type { ShootAt } from "./shell-shots.ts";
import { startStack, type Stack } from "./stack.ts";

export const WIZARD_WIDTHS = [375, 834, 1280] as const;
export const WIZARD_THEMES = ["light", "dark"] as const;
export const DEMO_MAILBOX = "founder@example.com";
export const POSTAL_ADDRESS = "1 Example Street, London";
export const TITLES = {
  offer: "What are you selling?",
  persona: "Who are you writing to?",
  sequence: "Which emails does it send?",
  mailboxes: "Which mailboxes send it?",
  companies: "Which companies can it write to?",
  review: "Check it, then launch",
  provider: "Where is the mailbox you send from?",
  signin: "Sign in to the mailbox you send from",
  smtp: "Enter the server details",
} as const;

/** A wizard step, once its question and the shell are on the page. */
export async function onStep(page: Page, title: string | RegExp): Promise<void> {
  await page.getByRole("heading", { level: 1, name: title }).waitFor();
  await page
    .getByRole("button", { name: /^(More|Menu)$|Switch workspace/ })
    .first()
    .waitFor();
}

/** Visible controls in a wizard (and its Help sheet) under the target size (44 px on touch, 24 px with a mouse); a radio's whole label is its target. */
export function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(({ touch, fine }) => {
    const min = matchMedia("(pointer: coarse)").matches ? touch : fine;
    const controls = document.querySelectorAll<HTMLElement>(
      [".ce-wz", ".ce-drawer__body"]
        .flatMap((scope) => [
          `${scope} button:not([role="radio"])`,
          `${scope} a`,
          `${scope} summary`,
          `${scope} label.ce-choice-card`,
          `${scope} label.ce-check`,
          `${scope} input:not([type="radio"], [type="checkbox"])`,
        ])
        .join(", "),
    );
    return [...controls]
      .filter((control) => control.offsetParent !== null)
      .filter((control) => control.getBoundingClientRect().height < min)
      .map((control) => `${control.tagName} ${control.textContent}`.trim());
  }, TARGETS);
}

export const radio = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true }).check();

/** The new campaign wizard from the demo's offer and persona to its sequence question. */
export async function walkToSequence(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/campaigns/new`);
  await onStep(page, TITLES.offer);
  await radio(page, "InvoiceBot");
  await page.getByRole("button", { name: "Continue to persona" }).click();
  await onStep(page, TITLES.persona);
  await radio(page, "Agency finance lead");
  await page.getByRole("button", { name: "Continue to sequence" }).click();
  await onStep(page, TITLES.sequence);
}

/** Saves a draft named `name` on the demo's free sequence; answers its id. */
export async function makeDraft(stack: Stack, page: Page, name: string): Promise<string> {
  await walkToSequence(stack, page);
  await page.getByRole("textbox", { name: "Campaign name" }).fill(name);
  await radio(page, "Agency finance leads");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await onStep(page, TITLES.mailboxes);
  return new URL(page.url()).searchParams.get("draft") ?? "";
}

/** Picks the demo's mailbox and the footer, then moves on to the companies. */
export async function fillPool(page: Page): Promise<void> {
  await page.getByRole("checkbox", { name: DEMO_MAILBOX, exact: true }).check();
  await page.getByRole("textbox", { name: "Postal address" }).fill(POSTAL_ADDRESS);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await onStep(page, TITLES.companies);
}

/** Every step of the new campaign wizard, with the demo seeded. */
export async function shootCampaignWizard(stack: Stack, page: Page, shootAt: ShootAt) {
  seedDemoDatabase(stack);
  const draft = await makeDraft(stack, page, "Agency founders");
  await fillPool(page);
  const at = (step: string) => `${stack.appOrigin}/campaigns/new?draft=${draft}&step=${step}`;
  await shootAt("offer", WIZARD_WIDTHS, async (shot) => {
    await shot.goto(`${stack.appOrigin}/campaigns/new`);
    await onStep(shot, TITLES.offer);
    await radio(shot, "InvoiceBot");
  });
  await shootAt("persona", WIZARD_WIDTHS, async (shot) => {
    await shot.goto(at("persona"));
    await onStep(shot, TITLES.persona);
  });
  await shootAt("sequence", WIZARD_WIDTHS, async (shot) => {
    // A second draft: the first one's sequence shows as taken.
    await walkToSequence(stack, shot);
  });
  for (const step of ["mailboxes", "companies", "review"] as const)
    await shootAt(step, WIZARD_WIDTHS, async (shot) => {
      await shot.goto(at(step));
      await onStep(shot, TITLES[step]);
    });
  await shootAt("help", [375, 834], async (shot) => {
    await shot.goto(at("persona"));
    await onStep(shot, TITLES.persona);
    await shot.getByRole("button", { name: "Help for this step" }).click();
    await shot.getByRole("dialog", { name: "Help" }).getByText("About this step").waitFor();
  });
  await shootAt("all-steps", [375], async (shot) => {
    await shot.goto(at("review"));
    await onStep(shot, TITLES.review);
    await shot.getByText("All steps").click();
    await shot.getByRole("button", { name: "Offer, done" }).waitFor();
  });
}

const FAKE_APP = {
  id: "app_01JD0000000000000000SHOTS",
  name: "Brightside Google",
  provider: "google",
  scope: "workspace",
};
const FAKE_LINK = "https://accounts.google.com/o/oauth2/v2/auth?client_id=example&state=example";

/** The page's stand-ins: a Google app to sign in through, and the link it would give. */
async function withGoogleApp(stack: Stack, page: Page): Promise<void> {
  await page.route(`${stack.apiOrigin}/v1/mailboxes/connect-options`, async (route) => {
    const response = await route.fetch();
    const options = (await response.json()) as { apps: unknown[] };
    await route.fulfill({ response, json: { ...options, apps: [FAKE_APP, ...options.apps] } });
  });
  await page.route(`${stack.apiOrigin}/v1/mailboxes/oauth/start`, (route) =>
    route.fulfill({ json: { authorizationUrl: FAKE_LINK } }),
  );
}

/** Every step of connect a mailbox, with the demo's mailboxes. */
export async function shootMailboxWizard(stack: Stack, page: Page, shootAt: ShootAt) {
  seedDemoDatabase(stack);
  const listed = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/v1/mailboxes",
  );
  await page.goto(`${stack.appOrigin}/mailboxes/connect`);
  const answer = (await (await listed).json()) as { items: { id: string; address: string }[] };
  const demo = answer.items.find((each) => each.address === DEMO_MAILBOX)?.id ?? "";
  const connect = `${stack.appOrigin}/mailboxes/connect`;
  await shootAt("provider", WIZARD_WIDTHS, async (shot) => {
    await withGoogleApp(stack, shot);
    await shot.goto(connect);
    await onStep(shot, TITLES.provider);
    await shot
      .getByRole("region", { name: "Connected mailboxes" })
      .getByText(DEMO_MAILBOX)
      .waitFor();
  });
  await shootAt("signin", WIZARD_WIDTHS, async (shot) => {
    await withGoogleApp(stack, shot);
    await shot.goto(`${connect}?provider=google`);
    await onStep(shot, TITLES.signin);
  });
  await shootAt("signin-link", WIZARD_WIDTHS, async (shot) => {
    await withGoogleApp(stack, shot);
    await shot.goto(`${connect}?provider=google`);
    await onStep(shot, TITLES.signin);
    await shot
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], { origin: stack.appOrigin });
    await shot.getByRole("button", { name: "Copy sign-in link" }).click();
    await shot.getByRole("textbox", { name: "Sign-in link" }).waitFor();
  });
  await shootAt("smtp", WIZARD_WIDTHS, async (shot) => {
    await shot.goto(`${connect}?provider=smtp`);
    await onStep(shot, TITLES.smtp);
  });
  await shootAt("smtp-code", WIZARD_WIDTHS, async (shot) => {
    // Hosted mode's answer when the check email was not found over IMAP (CR-139).
    await shot.route(`${stack.apiOrigin}/v1/mailboxes/smtp`, (route) =>
      route.fulfill({
        status: 409,
        json: {
          error: {
            code: "mailbox.address_unproven",
            kind: "permanent",
            message: "Enter the code.",
            details: { codeMinutes: 30 },
            correlationId: "cor_shot",
          },
        },
      }),
    );
    await shot.goto(`${connect}?provider=smtp`);
    await onStep(shot, TITLES.smtp);
    const form = shot.getByRole("form", { name: "Connect with SMTP and IMAP" });
    await form.getByLabel("Email address").fill("sam@example.com");
    await form.getByLabel("App password").fill("fake-app-password");
    await form.getByLabel("SMTP server").fill("smtp.example.com");
    await form.getByLabel("IMAP server").fill("imap.example.com");
    await shot.getByRole("button", { name: "Test and connect" }).click();
    await form.getByLabel("6-digit code").fill("482913");
  });
  await shootAt("ready", WIZARD_WIDTHS, async (shot) => {
    await shot.goto(`${connect}?provider=smtp&connected=${demo}`);
    await onStep(shot, `${DEMO_MAILBOX} is connected`);
  });
  await shootAt("help", [375, 834], async (shot) => {
    await withGoogleApp(stack, shot);
    await shot.goto(`${connect}?provider=google`);
    await onStep(shot, TITLES.signin);
    await shot.getByRole("button", { name: "Help for this step" }).click();
    await shot.getByRole("dialog", { name: "Help" }).getByText("Before you start").waitFor();
  });
}

const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));

/** Run on its own: a fresh stack, setup, the demo, then only the wizards' screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const setup = await context.newPage();
    await finishSetup(stack, setup);
    const saved: string[] = [];
    const shootTo =
      (folder: string): ShootAt =>
      async (state, widths, open) => {
        mkdirSync(join(OUT, folder), { recursive: true });
        for (const theme of WIZARD_THEMES)
          for (const width of widths) {
            const page = await context.newPage();
            await page.setViewportSize({ width, height: 900 });
            await page.addInitScript((choice) => {
              window.localStorage.setItem("ce-theme", choice);
            }, theme);
            await open(page);
            await page.waitForFunction(() =>
              document.getAnimations().every((animation) => animation.playState !== "running"),
            );
            const name = `${state}-${String(width)}-${theme}.png`;
            await page.screenshot({ path: join(OUT, folder, name), fullPage: true });
            saved.push(`docs/screenshots/${folder}/${name}`);
            await page.close();
          }
      };
    await shootCampaignWizard(stack, setup, shootTo("campaign-wizard"));
    await shootMailboxWizard(stack, setup, shootTo("mailbox-connect"));
    await setup.close();
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
