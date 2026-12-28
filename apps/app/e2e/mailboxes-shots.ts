/**
 * The Mailboxes screenshots (F-018, F-021, F-022, D-024), with the demo
 * seeded: its three mailboxes (the owner's, `alex@` waiting to be
 * reconnected and `hello@` still warming up) and its sending domain
 * failing DMARC. Today's sends and bounces live in each mailbox's
 * coordinator, which a seed cannot write, so the browser answers the health
 * list (page.route) from the real one with a working day's numbers filled
 * in: the owner's mailbox 18 of 30 with one bounce in 240, `hello@` paused
 * after 3 of 25 bounced. Then a signature being written, a mailbox's
 * sender details (CR-164), its bounce limits (CR-183) and the choice of
 * test email (CR-163), and where a placement test landed (CR-252). Nothing is
 * sent or saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

interface Health {
  address: string;
  sending: Record<string, unknown>;
}

/** A working day's sending, per mailbox address prefix. */
const DAY: Readonly<Record<string, Record<string, unknown>>> = {
  founder: {
    slotsToday: 18,
    dailyCap: 30,
    warming: false,
    bounces: { sent: 240, bounced: 1, rate: 1 / 240 },
  },
  hello: {
    paused: true,
    pausedAt: Date.now(),
    slotsToday: 6,
    dailyCap: 9,
    warming: true,
    bounces: { sent: 25, bounced: 3, rate: 3 / 25 },
  },
  alex: {
    slotsToday: 0,
    dailyCap: 30,
    warming: false,
    bounces: { sent: 212, bounced: 2, rate: 2 / 212 },
  },
};

const placed = (address: string, result: string, sameDomain = false) => ({
  mailboxId: `mbx_${address}`,
  address,
  sameDomain,
  result,
  resultAt: Date.now(),
});

const PLACEMENT = {
  items: [
    {
      id: "plt_01JD0000000000000000000001",
      mailboxId: "mbx_01JD0000000000000000000001",
      subject: "A question about your invoices",
      sentAt: Date.now() - 5 * 60_000,
      finished: true,
      copies: [
        placed("sam.personal@gmail.example", "tab"),
        placed("sam.personal@yahoo.example", "spam"),
        placed("hello@example.com", "inbox", true),
      ],
    },
  ],
};

async function withWorkingDay(page: Page): Promise<void> {
  await page.route(/\/v1\/mailboxes\/health$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Health[] };
    const items = body.items.map((item) => {
      const prefix = item.address.slice(0, item.address.indexOf("@"));
      return { ...item, sending: { ...item.sending, ...(DAY[prefix] ?? {}) } };
    });
    await route.fulfill({ response, json: { items } });
  });
}

/** A mailbox's own row: the emails waiting to be sent name their mailbox too (CR-202). */
export function mailboxRow(page: Page, address: string) {
  return page
    .getByRole("table", { name: "Mailboxes, their sends today and their health" })
    .getByRole("row")
    .filter({ hasText: address });
}

/** Opens the Mailboxes screen with the demo's mailboxes and domains on it. */
export async function openMailboxes(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/mailboxes`);
  await mailboxRow(page, "founder@example.com").waitFor();
  await page.getByRole("table", { name: "Sending domains and their DNS checks" }).waitFor();
}

export async function shootMailboxes(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  const open = (page: Page) => openMailboxes(stack, page);
  await shoot("as-seeded", open);
  await shoot("", async (page) => {
    await withWorkingDay(page);
    await open(page);
    await page.getByText("hello@example.com is paused for bounces.").waitFor();
  });
  const choose = async (page: Page, item: string) => {
    await withWorkingDay(page);
    await open(page);
    await page.getByRole("button", { name: "Actions for founder@example.com" }).click();
    await page.getByRole("menuitem", { name: item }).click();
    await page.getByRole("menu").waitFor({ state: "detached" });
    // From the top, so the full-page shot draws the fixed dialog in its place.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
  };
  await shoot("signature", async (page) => {
    await choose(page, "Edit its signature");
    await page
      .getByRole("dialog")
      .getByRole("textbox", { name: "Signature" })
      .fill("{{sender_name}}\n{{our_company}}, invoicing for agencies\n{{our_website}}");
  });
  await shoot("sender", async (page) => {
    await choose(page, "Edit sender details");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Job title").fill("Founder");
    await dialog.getByLabel("Booking link").fill("https://cal.example/sam");
  });
  // CR-183: one mailbox's own bounce limits.
  await shoot("bounce-limits", async (page) => {
    await choose(page, "Edit bounce limits");
    await page.getByRole("dialog").getByLabel("Fewest bounces before it pauses").fill("5");
  });
  await shoot("test-email", async (page) => {
    await choose(page, "Send me a test");
    await page
      .getByRole("dialog")
      .locator("label.ce-check", { hasText: /^Agency finance leads$/ })
      .click();
    await page.getByRole("spinbutton", { name: "Which of its emails" }).waitFor();
  });
  // CR-252: where the last placement test landed.
  await shoot("placement", async (page) => {
    await page.route(/\/placement-tests$/, (route) => route.fulfill({ json: PLACEMENT }));
    await choose(page, "Test inbox placement");
    await page.getByRole("dialog").getByText("At least one copy went to spam").waitFor();
  });
  // CR-157: who sees a mailbox, asked before it changes.
  await shoot("make-private", async (page) => {
    await withWorkingDay(page);
    await open(page);
    await page.getByRole("button", { name: "Make private: hello@example.com" }).click();
    await page.getByRole("dialog").waitFor();
  });
  await shoot("share", async (page) => {
    await withWorkingDay(page);
    await page.route(/\/v1\/mailboxes\/health$/, async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { items: { address: string }[] };
      const items = body.items.map((item) =>
        item.address === "hello@example.com" ? { ...item, visibility: "personal" } : item,
      );
      await route.fulfill({ response, json: { items } });
    });
    await open(page);
    await page.getByRole("button", { name: "Share hello@example.com" }).click();
    await page.getByRole("dialog").waitFor();
  });
}
