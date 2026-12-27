/**
 * The review screenshots (F-041, D-024), with the demo seeded: the queue
 * (the people the demo sequence has not enrolled, best fit first) beside
 * the first prospect's first email, footnoted to its evidence; a prospect
 * opened on its own (at 375 px it replaces the list); its draft being
 * edited; one an agent rewrote (CR-163, answered in the browser from the
 * real one); one whose address cannot be written to (CR-240); and the approve dialog with the demo's campaign (T-053).
 * Nothing is approved, so nothing is saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** The people in the queue: above them the list also links to automatic approval (CR-241). */
export const waitingPeople = (page: Page) =>
  page.getByRole("region", { name: "Waiting for review" }).locator('a[href*="contact="]');

/** Opens the review queue and waits for its first prospect's first email. */
export async function openReview(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/review`);
  await page.getByRole("heading", { level: 1, name: "Review" }).waitFor();
  await waitingPeople(page).first().waitFor();
}

/** Opens one prospect from the queue by the company and person its row names. */
export async function openProspect(page: Page, who: string): Promise<void> {
  await page
    .getByRole("region", { name: "Waiting for review" })
    .getByRole("link")
    .filter({ hasText: who })
    .click();
  await page
    .getByRole("region", { name: "Prospect" })
    .getByText(/^Subject: /)
    .waitFor();
}

const GROUP_ID = "egr_01JD0000000000000000000001";

/**
 * A group of first emails being read (CR-185), answered in the browser: the
 * demo has too few emails for one. Its sample is the demo's own emails.
 */
export async function openGroup(stack: Stack, page: Page): Promise<void> {
  const summary = {
    ...{ id: GROUP_ID, status: "reading", campaignId: "cam_01JD0000000000000000000001" },
    ...{ campaignName: "Agency finance leads", writtenWith: "v1", emails: 24 },
    ...{ startedAt: Date.now(), stopReason: null, note: null, startedBy: null },
    ...{ decidedBy: null, decidedAt: null },
  };
  await openReview(stack, page);
  const links = page.getByRole("region", { name: "Waiting for review" }).getByRole("link");
  const hrefs = await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")));
  const contacts = hrefs.flatMap((href) => /contact=(ct_\w+)/.exec(href ?? "")?.[1] ?? []);
  const sample = contacts.slice(0, 4).map((contactId, at) => ({
    ...{ contactId, runId: "run_01JD0000000000000000000001", contactName: "Prospect" },
    ...{ companyName: `Company ${String(at + 1)}`, state: at === 0 ? "approved" : "waiting" },
    why: null,
  }));
  const counts = { toRead: 3, read: 1, edited: 0, rest: 20, approvedTogether: 0, left: 0 };
  await page.route(/\/v1\/email-groups/, (route) =>
    route.fulfill({
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      json: route.request().url().includes(GROUP_ID)
        ? {
            ...summary,
            ...{ counts: { ...counts, unsent: 0 }, sample, left: [] },
            ...{ mayApproveRest: false, maySendBack: false, mayUndo: false },
          }
        : { possible: [], groups: [summary] },
    }),
  );
  await page.reload();
  await page.getByRole("link", { name: "Go on reading" }).click();
  const reading = page.getByRole("region", { name: "Emails to read" });
  await reading.getByText("Company 2").waitFor();
}

/** Saves docs/screenshots/review/. */
export async function shootReview(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("", async (page) => {
    await openReview(stack, page);
    if (await page.getByRole("region", { name: "Prospect" }).isVisible())
      await page
        .getByRole("region", { name: "Prospect" })
        .getByText(/^Subject: /)
        .waitFor();
  });
  await shoot("prospect", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
  });
  await shoot("group", (page) => openGroup(stack, page));
  await shoot("edit", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByRole("button", { name: "Edit draft" }).click();
    await page.getByRole("textbox", { name: "Opener" }).waitFor();
  });
  await shoot("rewritten", async (page) => {
    await page.route(/\/v1\/review\/ct_[^/]+$/, async (route) => {
      const response = await route.fetch();
      const item = (await response.json()) as Record<string, unknown>;
      const edit = { by: "founder", byAgent: true, at: Date.now() };
      await route.fulfill({ response, json: { ...item, edit } });
    });
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByText(/^An agent rewrote this email on /).waitFor();
  });
  // CR-240: an address that cannot be written to, answered in the browser from the real one.
  await shoot("refused", async (page) => {
    await page.route(/\/v1\/review\/ct_[^/]+$/, async (route) => {
      const response = await route.fetch();
      const item = (await response.json()) as { contact: { email: object | null } };
      const email = { ...item.contact.email, status: "invalid", reason: "no_mx" };
      const contact = { ...item.contact, email, refusal: "invalid" };
      await route.fulfill({ response, json: { ...item, contact } });
    });
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByRole("link", { name: "Fix the address" }).waitFor();
  });
  await shoot("time-zone", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByRole("button", { name: "Approve and enrol" }).click();
    const dialog = page.getByRole("dialog", { name: /^Approve and enrol/ });
    await dialog.getByRole("combobox", { name: "Prospect's time zone" }).click();
    const list = page.getByRole("dialog", { name: "Search by city, country or offset" });
    await list.getByRole("combobox").fill("india");
    await list.getByRole("option", { name: "Kolkata, India" }).waitFor();
  });
  await shoot("approve", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page
      .getByRole("region", { name: "Prospect" })
      .getByRole("button", { name: "Approve and enrol" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Approve and enrol Arjun Mehta" });
    await dialog.getByRole("radio", { name: "Agency finance leads" }).waitFor();
  });
}
