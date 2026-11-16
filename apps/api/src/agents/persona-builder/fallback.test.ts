// T-045: without a Browser Run binding (`wrangler dev`, the Workers tests'
// top level), the persona agent reads pages with the Worker's own `fetch`,
// the offer agent's careful reader, from the fake product site. No real
// host is reached.
import { describe, expect, it } from "vitest";
import { PAGE_HTML } from "../../features/offers/fixtures/offers.ts";
import {
  BLANK,
  member,
  NO_CHANGES,
  offerAt,
  provisionedWorkspace,
  server,
  site,
  SITE,
  tell,
  useAgent,
  type Conversation,
} from "./fixtures/agent.ts";

useAgent({ browser: false });

describe("the persona agent without Browser Run", () => {
  it("AC-F034-3 reads the product's page with the Worker's fetch when the Worker has no BROWSER binding", async () => {
    const as = member((await provisionedWorkspace()).workspaceId);
    const offerId = await offerAt(as);
    site.html(SITE, PAGE_HTML);
    server.reply({ content: { reply: "Reading.", read: [SITE], changes: NO_CHANGES } });
    server.reply({ content: { reply: "It sends reminders.", changes: NO_CHANGES } });
    const response = await tell(as, "new", "What does our product do?", { ...BLANK, offerId });
    expect(response.status).toBe(200);
    const conversation = await response.json<Conversation>();
    expect(conversation.messages[1]?.pages).toEqual([
      { url: SITE, title: "InvoiceBot: payment reminders" },
    ]);
    expect(site.asked.map((asked) => asked.url)).toEqual([SITE]);
    expect(server.calls[1]?.prompt).toContain("Works with QuickBooks Online.");
  });
});
