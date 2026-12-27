/**
 * The settings screens' screenshots in the redesign (T-095, CR-114, D-024),
 * light and dark at 375, 834 and 1280 px: Connect an agent with agent
 * sign-in ready (``) and with Cursor's steps open (`cursor`), to
 * docs/screenshots/connect-agent/; the settings page (``) and each settings
 * screen (`provider-apps`, `contact-finding`, `auto-approval` (CR-241),
 * `tracking-domains`, `attributes` (CR-127), `developers`), to
 * docs/screenshots/settings/, and Attributes with a teammate picked under
 * Whose values (`attributes-team`, CR-129), and the sending rules sheet open
 * (`sending`, CR-139), Company details open (`company-details`, CR-164), Delete a person's sheet open (`data-rights`, CR-139), and Members who left
 * with Give to…'s sheet open (`transfers`, CR-139, the waiting items stubbed)
 * and booked meetings (booking-shots.ts, CR-158);
 * Settings: deployment (``, `tested`, `agent-client`), to
 * docs/screenshots/deployment/. Also the openers the browser checks share.
 * `pnpm screenshots` saves them with every screen; `node e2e/settings-shots.ts`
 * (from apps/app) saves only these, on a stack of its own. Fake values only.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Locator, type Page } from "playwright";
import { shootBooking } from "./booking-shots.ts";
import { openDeployment, saveAgentClient, sectionOf, shootDeployment } from "./deployment-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

export const SETTINGS_WIDTHS = [375, 834, 1280] as const;
export const AGENT_PATH = "/settings/connect-agent";
const SHOTS_AGENT_CLIENT = "shots-agent-client";
const SHOTS_AGENT_SECRET = "fake-agent-secret-shots-5e0d";

/** Every settings screen: its path, its title and its screenshot's name. */
export const SETTINGS_SCREENS = [
  { path: "/settings", heading: "Settings", state: "" },
  { path: "/settings/provider-apps", heading: "Provider apps", state: "provider-apps" },
  { path: "/settings/contact-finding", heading: "Contact finding", state: "contact-finding" },
  { path: "/settings/auto-approval", heading: "Automatic approval", state: "auto-approval" },
  { path: "/settings/tracking-domains", heading: "Tracking domains", state: "tracking-domains" },
  { path: "/settings/attributes", heading: "Attributes", state: "attributes" },
  { path: "/settings/developers", heading: "Developers", state: "developers" },
] as const;

export type ShootIn = (
  screen: string,
  state: string,
  widths: readonly number[],
  open: (page: Page) => Promise<void>,
) => Promise<void>;
type OpenPage = () => Promise<Page>;

export const TEAMMATE = "Sam Seller";
const TEAMMATE_EMAIL = "sam.seller@example.com";

/** CR-129: puts Sam Seller on the founder's workspace once, for an Owner to set their values. */
export function addTeammate(stack: Stack): void {
  const state = stack.buildbase.state;
  if ([...state.users.values()].some((user) => user.email === TEAMMATE_EMAIL)) return;
  const founders = [...state.workspaces.values()].find(
    (workspace) => workspace.name === "Founder workspace",
  );
  if (founders === undefined) throw new Error("the demo has no Founder workspace");
  const sam = stack.buildbase.addUser({ email: TEAMMATE_EMAIL, name: TEAMMATE });
  stack.buildbase.addMember(founders._id, sam._id, "editor");
}

/** Settings: Attributes with the teammate picked under Whose values (CR-129). */
export async function openTeammateValues(stack: Stack, page: Page): Promise<void> {
  await openSettingsScreen(stack, page, "/settings/attributes", "Attributes");
  await page.getByRole("combobox", { name: "Whose values" }).click();
  await page.getByRole("option", { name: TEAMMATE }).click();
  const theirs = page.getByRole("region", { name: `About ${TEAMMATE}` });
  await theirs.waitFor();
  await theirs.locator(".ce-skeleton").waitFor({ state: "detached" });
  // CR-130: choosing scrolls the picker into view and leaves it focused; a
  // full-page capture of a scrolled page draws the sticky sidebar part-way
  // down, so the shot is taken from the top with nothing focused, and the
  // pointer moved off whatever the scroll brought under it.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(() => window.scrollY === 0);
  await page.mouse.move(0, 0);
}

/**
 * Opens a sheet with the page at its top: a click would scroll the button
 * into view, and a full-page capture then draws the sheet part-way down.
 */
async function openSheetAtTop(button: Locator): Promise<void> {
  await button.evaluate((element) => {
    window.scrollTo(0, 0);
    if (element instanceof HTMLElement) element.click();
  });
}

/** Settings with the sending rules sheet open (CR-139). */
export async function openSendingRules(stack: Stack, page: Page): Promise<void> {
  await openSettingsScreen(stack, page, "/settings", "Settings");
  await openSheetAtTop(
    page.getByRole("region", { name: "Sending" }).getByRole("button", { name: "Edit" }),
  );
  await page.getByRole("dialog", { name: "Sending rules" }).waitFor();
}

/** Settings with Company details open and filled in, with a tag of its own (CR-164). */
export async function openCompanyDetails(stack: Stack, page: Page): Promise<void> {
  await openSettingsScreen(stack, page, "/settings", "Settings");
  await openSheetAtTop(
    page.getByRole("region", { name: "Company details" }).getByRole("button", { name: "Edit" }),
  );
  const sheet = page.getByRole("dialog", { name: "Company details" });
  for (const [label, text] of [
    ["Company name", "Brightside"],
    ["Company email", "hello@brightside.example"],
    ["Phone", "+44 20 7946 0000"],
    ["Website", "https://brightside.example"],
    ["Postal address", "Brightside Ltd, 1 Example Street, London"],
    ["Opt-out line", "Rather not hear from me? {{unsubscribe_link}}"],
  ] as const)
    await sheet.getByLabel(label, { exact: true }).fill(text);
  await sheet.getByRole("button", { name: "Add your own tag" }).click();
  await sheet.getByLabel("Tag 1 name").fill("vat_number");
  await sheet.getByLabel("Tag 1 text").fill("GB 123 4567 89");
  await sheet.getByLabel("Company name", { exact: true }).focus();
}

/** Settings with Data and privacy's Delete a person sheet open (CR-139). */
export async function openDeletePerson(stack: Stack, page: Page): Promise<void> {
  await openSettingsScreen(stack, page, "/settings", "Settings");
  await openSheetAtTop(
    page
      .getByRole("region", { name: "Data and privacy" })
      .getByRole("button", { name: "Delete a person" }),
  );
  await page.getByRole("dialog", { name: "Delete a person" }).waitFor();
}

/** Settings with a stubbed member who left and Give to…'s sheet open (CR-139). */
export async function openGiveItems(stack: Stack, page: Page): Promise<void> {
  const item = (type: string, id: string, label: string) => ({
    type,
    id,
    scope: "personal",
    ownerId: "cccccccccccccccccccccccc",
    state: "awaiting_transfer",
    label,
  });
  await page.route(`${stack.apiOrigin}/v1/ownership/transfers`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify({
        items: [
          item("mailbox", "mbx_01JD0000000000000000000031", "lee.leaver@example.com"),
          item("persona", "prs_01JD0000000000000000000032", "Agency finance lead"),
          item("offer", "off_01JD0000000000000000000033", "Month-end close audit"),
        ],
        next: null,
        nextCursor: null,
      }),
    }),
  );
  await openSettingsScreen(stack, page, "/settings", "Settings");
  await openSheetAtTop(
    page
      .getByRole("region", { name: "Members who left" })
      .getByRole("button", { name: "Give to…" }),
  );
  await page.getByRole("dialog", { name: "Give their items to a member" }).waitFor();
}

/** A settings screen once its title, its first read and the shell are on the page. */
export async function openSettingsScreen(
  stack: Stack,
  page: Page,
  path: string,
  heading: string,
): Promise<void> {
  await page.goto(`${stack.appOrigin}${path}`);
  await page.getByRole("heading", { level: 1, name: heading }).waitFor();
  await page
    .getByRole("button", { name: /^(More|Menu)$|Switch workspace/ })
    .first()
    .waitFor();
  await page.locator(".ce-skeleton").first().waitFor({ state: "detached" });
}

/** Connect an agent, once the server has said where agents connect. */
export async function openConnectAgent(stack: Stack, page: Page): Promise<void> {
  await openSettingsScreen(stack, page, AGENT_PATH, "Connect an agent");
  await page.getByRole("group", { name: "MCP address" }).waitFor();
}

/** Saves a BuildBase agent client on Settings: deployment unless one is saved (CR-111). */
export async function ensureAgentClient(stack: Stack, page: Page): Promise<void> {
  await openDeployment(stack, page);
  const section = sectionOf(page, "mcp");
  if ((await section.getByText("No agent client is saved.", { exact: false }).count()) > 0)
    await saveAgentClient(page, SHOTS_AGENT_CLIENT, SHOTS_AGENT_SECRET);
}

/** Saves docs/screenshots/connect-agent/, settings/ and deployment/. */
export async function shootSettings(
  stack: Stack,
  newPage: OpenPage,
  shootIn: ShootIn,
): Promise<void> {
  for (const { path, heading, state } of SETTINGS_SCREENS)
    await shootIn("settings", state, SETTINGS_WIDTHS, (page) =>
      openSettingsScreen(stack, page, path, heading),
    );
  await shootIn("settings", "sending", SETTINGS_WIDTHS, (page) => openSendingRules(stack, page));
  await shootIn("settings", "company-details", SETTINGS_WIDTHS, (page) =>
    openCompanyDetails(stack, page),
  );
  await shootIn("settings", "data-rights", SETTINGS_WIDTHS, (page) =>
    openDeletePerson(stack, page),
  );
  await shootIn("settings", "transfers", SETTINGS_WIDTHS, (page) => openGiveItems(stack, page));
  await shootBooking(stack, newPage, (state, open) =>
    shootIn("settings", state, SETTINGS_WIDTHS, open),
  );
  addTeammate(stack);
  await shootIn("settings", "attributes-team", SETTINGS_WIDTHS, (page) =>
    openTeammateValues(stack, page),
  );
  await shootDeployment(stack, newPage, (screen, state, open) =>
    shootIn(screen, state, SETTINGS_WIDTHS, open),
  );
  const setup = await newPage();
  await ensureAgentClient(stack, setup);
  await setup.close();
  await shootIn("connect-agent", "", SETTINGS_WIDTHS, async (page) => {
    await openConnectAgent(stack, page);
    await page.getByText("Agent sign-in ready").waitFor();
  });
  await shootIn("connect-agent", "cursor", SETTINGS_WIDTHS, async (page) => {
    await openConnectAgent(stack, page);
    await page.getByRole("tab", { name: "Cursor" }).click();
    await page.getByRole("button", { name: "Copy the mcp.json settings" }).waitFor();
  });
}

const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));
const THEMES = ["light", "dark"] as const;
const HEIGHT = 900;

/** Run on its own: a fresh stack, setup, then only these screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const setup = await context.newPage();
    await finishSetup(stack, setup);
    await setup.close();
    const saved: string[] = [];
    const shootIn: ShootIn = async (screen, state, widths, open) => {
      mkdirSync(join(OUT, screen), { recursive: true });
      for (const theme of THEMES)
        for (const width of widths) {
          const page = await context.newPage();
          await page.setViewportSize({ width, height: HEIGHT });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await open(page);
          await page.waitForFunction(() =>
            document.getAnimations().every((animation) => animation.playState !== "running"),
          );
          const name = `${state === "" ? "" : `${state}-`}${String(width)}-${theme}.png`;
          await page.screenshot({ path: join(OUT, screen, name), fullPage: true });
          saved.push(`docs/screenshots/${screen}/${name}`);
          await page.close();
        }
    };
    await shootSettings(stack, () => context.newPage(), shootIn);
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
