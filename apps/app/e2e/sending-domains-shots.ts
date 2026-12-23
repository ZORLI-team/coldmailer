/**
 * The Sending domains screenshots (F-022, D-024), with the demo seeded and
 * a fake DNS-over-HTTPS resolver set as the instance's resolver (no real
 * DNS is asked): the demo's domain failing DMARC with the record to add;
 * then with an outreach domain passing and the main domain named, which is
 * shown as blocked for cold campaigns.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import { passingDomain, startFakeDns, useFakeResolver } from "./fake-dns.ts";
import type { Stack } from "./stack.ts";

const POLL_MS = 50;

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;
type OpenPage = () => Promise<Page>;

const OUTREACH = "getbrightside.example";
const MAIN = "brightside.example";

/** The table of DNS checks: the one below it names the same domains (CR-169). */
const checks = (page: Page) =>
  page.getByRole("table", { name: "Sending domains and their DNS checks" });

export async function shootSendingDomains(
  stack: Stack,
  newPage: OpenPage,
  shoot: Shoot,
): Promise<void> {
  const dns = await startFakeDns();
  try {
    seedDemoDatabase(stack);
    useFakeResolver(stack, dns);
    const domains = `${stack.appOrigin}/mailboxes/domains`;
    const opened = async (page: Page) => {
      await page.goto(domains);
      await checks(page).getByRole("row").filter({ hasText: "example.com" }).waitFor();
      await page.getByRole("region", { name: "What to fix" }).waitFor();
    };
    await shoot("", opened);

    const page = await newPage();
    await opened(page);
    for (const domain of [OUTREACH, MAIN]) {
      passingDomain(dns, domain);
      const form = page.getByRole("form", { name: "Add a sending domain" });
      await form.getByLabel("Domain", { exact: true }).fill(domain);
      await form.getByRole("button", { name: "Add and check" }).click();
      await checks(page)
        .getByRole("row")
        .filter({ hasText: domain })
        .getByText("Ready to send")
        .waitFor();
      // The form clears itself once the add settles: fill the next domain only after that,
      // or the clearing empties it again.
      const field = form.getByLabel("Domain", { exact: true });
      while ((await field.inputValue()) !== "") await page.waitForTimeout(POLL_MS);
    }
    const main = page.getByRole("form", { name: "Main domain" });
    await main.getByLabel("Main domain", { exact: true }).fill(MAIN);
    await main.getByRole("button", { name: "Save main domain" }).click();
    await page.getByText(`Your main domain, ${MAIN}, is blocked`, { exact: false }).waitFor();
    await page.close();
    await shoot("configured", async (shot) => {
      await opened(shot);
      await checks(shot)
        .getByRole("row")
        .filter({ hasText: MAIN })
        .getByText("Main domain: replies only")
        .waitFor();
    });
  } finally {
    await dns.close();
  }
}
