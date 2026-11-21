// T-064: the persona agent in hosted mode (AC-F050-1; CR-069) on its Durable
// Object, with a fake Browser Run binding, the fake model server and the
// fake BuildBase's credits: a turn holds credits first and settles at what
// it used; without credits the turn is refused with 402 and a clear message,
// and no page is read or model asked.
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  BLANK,
  browser,
  member,
  NO_CHANGES,
  offerAt,
  provisionedWorkspace,
  send,
  server,
  SITE,
  tell,
  useAgent,
  type Conversation,
} from "../../agents/persona-builder/fixtures/agent.ts";
import { useHostedBilling } from "./fixtures/hosted.ts";

useAgent();
const hosted = useHostedBilling();

async function workspace() {
  const { workspaceId } = await provisionedWorkspace();
  return member(workspaceId);
}

describe("the persona agent in hosted mode", () => {
  it("AC-F050-1 a turn that reads pages holds credits first and settles at what it used", async () => {
    const t = hosted();
    t.credits(100);
    const as = await workspace();
    const offerId = await offerAt(as);
    browser.page(SITE, { html: "<p>Invoices for agencies.</p>", title: "InvoiceBot" });
    server.reply({ content: { reply: "Reading.", read: [SITE], changes: NO_CHANGES } });
    server.reply({ content: { reply: "Read it.", changes: NO_CHANGES } });
    const response = await tell(as, "new", "Agencies that bill monthly.", { ...BLANK, offerId });
    expect(response.status).toBe(200);
    expect((await response.json<Conversation>()).messages).toHaveLength(2);
    const [hold] = t.holds();
    expect(hold).toMatchObject({ amount: 5, status: "settled" });
    expect(hold?.key).toMatch(/^persona:/);
    expect(hold?.settled).toBeGreaterThan(0);
  });

  it("AC-F050-1 without credits the turn is refused with a clear message and the conversation stays", async () => {
    const t = hosted();
    t.credits(2);
    const as = await workspace();
    const refused = await tell(as, "new", "Agencies that bill monthly.");
    expect(refused.status).toBe(402);
    const error = await errorOf(refused);
    expect(error.code).toBe("billing.insufficient_credits");
    expect(error.message).toMatch(/run out of credits/);
    expect(server.calls).toEqual([]);
    expect(browser.asked).toEqual([]);
    const conversation = await send("GET", "/v1/personas/new/agent", as);
    expect((await conversation.json<Conversation>()).messages).toEqual([]);
  });
});
