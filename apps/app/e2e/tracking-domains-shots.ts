/**
 * The Settings: tracking domains screenshots (F-045, D-024), with a fake
 * Cloudflare for SaaS API set as the instance's (no real Cloudflare API is
 * called): before Cloudflare for SaaS is set up (`setup`); with one domain
 * Pending, its CNAME to add shown (``); once it is Active (`active`); and
 * its removal confirmation (`remove`, T-085), which is left unconfirmed.
 * Then the unsubscribe page a cold email links to on that tracking domain
 * (T-060), in docs/screenshots/unsubscribe/ as `tracking-host`.
 */
import type { Page } from "playwright";
import {
  FAKE_SAAS_TOKEN,
  FAKE_ZONE,
  startFakeCloudflare,
  useFakeCloudflare,
} from "./fake-cloudflare.ts";
import type { Stack } from "./stack.ts";
import { serveTrackingHost, trackingHostUnsubscribeLink } from "./tracking-host.ts";

type ByScreen = (
  screen: string,
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;
type OpenPage = () => Promise<Page>;

const HOSTNAME = "track.brightside.example";

export async function shootTrackingDomains(
  stack: Stack,
  newPage: OpenPage,
  byScreen: ByScreen,
): Promise<void> {
  const shoot = (state: string, open: (page: Page) => Promise<void>) =>
    byScreen("tracking-domains", state, open);
  const cloudflare = await startFakeCloudflare();
  try {
    useFakeCloudflare(stack, cloudflare);
    const screen = `${stack.appOrigin}/settings/tracking-domains`;
    const opened = (ready: (page: Page) => Promise<void>) => async (page: Page) => {
      await page.goto(screen);
      await page.getByRole("heading", { level: 1, name: "Tracking domains" }).waitFor();
      await ready(page);
    };
    await shoot(
      "setup",
      opened((page) => page.getByText("Tracking domains are not set up yet.").waitFor()),
    );

    const page = await newPage();
    await opened(() => Promise.resolve())(page);
    const setup = page.getByRole("form", { name: "Cloudflare for SaaS (this instance)" });
    await setup.getByLabel("Zone id", { exact: true }).fill(FAKE_ZONE.id);
    await setup.getByLabel("API token", { exact: true }).fill(FAKE_SAAS_TOKEN);
    await setup.getByRole("button", { name: "Test and save" }).click();
    await page.getByText(`Connected to the zone ${FAKE_ZONE.name}`, { exact: false }).waitFor();
    const form = page.getByRole("form", { name: "Add a tracking domain" });
    await form.getByLabel("Hostname", { exact: true }).fill(HOSTNAME);
    await form.getByRole("button", { name: "Add tracking domain" }).click();
    await page.getByRole("row").filter({ hasText: HOSTNAME }).getByText("Pending").waitFor();
    await page.close();
    await shoot(
      "",
      opened((shot) => shot.getByRole("region", { name: "Records to add" }).waitFor()),
    );

    cloudflare.activate(HOSTNAME);
    const check = await newPage();
    await opened(() => Promise.resolve())(check);
    await check.getByRole("button", { name: `Actions for ${HOSTNAME}` }).click();
    await check.getByRole("menuitem", { name: "Check now" }).click();
    await check.getByRole("row").filter({ hasText: HOSTNAME }).getByText("Active").waitFor();
    await check.close();
    await shoot(
      "active",
      opened((shot) =>
        shot.getByRole("row").filter({ hasText: HOSTNAME }).getByText("Active").waitFor(),
      ),
    );
    await shoot(
      "remove",
      opened(async (shot) => {
        await shot.getByRole("button", { name: `Actions for ${HOSTNAME}` }).click();
        await shot.getByRole("menuitem", { name: "Remove" }).click();
        await shot.getByRole("dialog", { name: `Remove ${HOSTNAME}?` }).waitFor();
      }),
    );
    const workspaceLink = (address: string) =>
      trackingHostUnsubscribeLink(stack, HOSTNAME, address);
    await byScreen("unsubscribe", "tracking-host", async (shot) => {
      await serveTrackingHost(shot, stack, HOSTNAME);
      await shot.goto(await workspaceLink("reader.tracking@northwind.example"));
      const theme = await shot.evaluate(() => window.localStorage.getItem("ce-theme"));
      await shot.emulateMedia({ colorScheme: theme === "dark" ? "dark" : "light" });
      await shot.getByRole("heading", { level: 1, name: "Stop these emails?" }).waitFor();
    });
  } finally {
    await cloudflare.close();
  }
}
