// CR-159: the "What needs you" card as a host runs it: the MCP Apps
// handshake, what it shows and says, that prospects' words stay text, and
// that all it can do is open the app's screens and read again.
import { describe, expect, it } from "vitest";
import { cardHost } from "./card-host.js";

const APP = "https://app.example.com";
const ITEM = {
  kind: "first_emails_to_review",
  count: 3,
  more: false,
  title: "3 first emails to review",
  detail: "Copperleaf, Brightside and 1 more",
  action: "Review",
  app_url: `${APP}/review`,
};
const DATA = {
  items: [ITEM],
  allClear: false,
  unavailable: [],
  checkedAt: "2026-12-22T09:05:00.000Z",
  app_url: `${APP}/`,
};

describe("the What needs you card", () => {
  it("CR-159 greets the host, then shows each item with its link and when it was checked", async () => {
    const host = await cardHost({ context: { theme: "dark", locale: "en-GB", timeZone: "UTC" } });
    expect(host.asked.map((message) => message.method)).toEqual([
      "ui/initialize",
      "ui/notifications/initialized",
    ]);
    expect(host.asked[0]?.params).toMatchObject({ protocolVersion: "2026-01-26" });
    expect(host.document.querySelector("main")?.getAttribute("aria-busy")).toBe("true");
    await host.result(DATA);
    expect(host.document.querySelector("main")?.hasAttribute("aria-busy")).toBe(false);
    expect(host.document.querySelector("a.row")?.getAttribute("href")).toBe(ITEM.app_url);
    expect(host.words()).toContain(ITEM.title);
    expect(host.words()).toContain(ITEM.detail);
    expect(host.words()).toMatch(/Checked at 0?9:05/);
    expect(host.document.documentElement.style.colorScheme).toBe("dark");
    expect(host.document.documentElement.lang).toBe("en-GB");
  });

  it("CR-159 opens a screen through the host, and gives the address when the host refuses", async () => {
    const host = await cardHost({
      answer: ({ method }) => (method === "ui/open-link" ? new Error("denied") : {}),
    });
    await host.result(DATA);
    await host.click("a.row");
    expect(host.asked.at(-1)).toMatchObject({
      method: "ui/open-link",
      params: { url: ITEM.app_url },
    });
    expect(host.document.querySelector("#note")?.textContent).toContain(ITEM.app_url);
  });

  it("CR-159 says nothing needs you only when everything could be read", async () => {
    const host = await cardHost();
    await host.result({ ...DATA, items: [], allClear: true });
    expect(host.words()).toContain("Nothing needs you right now.");
    await host.result({ ...DATA, items: [], unavailable: ["inbox", "review"] });
    expect(host.words()).not.toContain("Nothing needs you");
    expect(host.words()).toContain("Could not check: inbox, review.");
  });

  it("CR-159 shows a prospect's words as text, and links only to web addresses", async () => {
    const host = await cardHost();
    const detail = '<img src=x onerror="document.title=1"><b>hi</b>';
    await host.result({
      ...DATA,
      items: [
        { ...ITEM, detail, app_url: "javascript:alert(1)" },
        { ...ITEM, app_url: "/review" },
      ],
    });
    expect(host.words()).toContain(detail);
    expect(host.document.querySelector("img, b")).toBeNull();
    expect(host.document.querySelectorAll("a.row")).toHaveLength(0);
  });

  it("CR-159 reads again with the same workspace, calling only its own read tool", async () => {
    const host = await cardHost({
      answer: ({ method }) =>
        method === "tools/call" ? { structuredContent: { ...DATA, items: [] } } : {},
    });
    const workspaceId = "0123456789abcdef01234567";
    await host.send({
      method: "ui/notifications/tool-input",
      params: { arguments: { workspaceId } },
    });
    await host.result(DATA);
    await host.click(".again");
    const calls = host.asked.filter((message) => message.method === "tools/call");
    expect(calls.map((call) => call.params)).toEqual([
      { name: "show_needs_you", arguments: { workspaceId } },
    ]);
    expect(host.words()).toContain("Nothing needs you right now.");
  });

  it("CR-159 keeps what it shows when reading again fails, and has no Refresh in a host that cannot", async () => {
    const failing = await cardHost({
      answer: ({ method }) => (method === "tools/call" ? { isError: true } : {}),
    });
    await failing.result(DATA);
    await failing.click(".again");
    expect(failing.words()).toContain(ITEM.title);
    expect(failing.words()).toContain("Could not refresh.");
    expect(failing.document.querySelector(".again")?.disabled).toBe(false);

    const plain = await cardHost({ capabilities: {} });
    await plain.result(DATA);
    expect(plain.document.querySelector(".again")).toBeNull();
  });

  it("CR-159 says so when the tool failed or was stopped, and reads an answer that is only text", async () => {
    const host = await cardHost();
    await host.send({ method: "ui/notifications/tool-result", params: { isError: true } });
    expect(host.words()).toContain("This could not be read.");
    await host.send({ method: "ui/notifications/tool-cancelled", params: {} });
    expect(host.words()).toContain("stopped before it finished");
    await host.send({
      method: "ui/notifications/tool-result",
      params: { content: [{ type: "text", text: JSON.stringify(DATA) }] },
    });
    expect(host.words()).toContain(ITEM.title);
  });

  it("CR-159 ignores messages that are not the host's, and answers the host's own requests", async () => {
    const host = await cardHost();
    await host.send(
      { method: "ui/notifications/tool-result", params: { structuredContent: DATA } },
      null,
    );
    expect(host.words()).not.toContain(ITEM.title);
    await host.send({ id: 90, method: "ui/resource-teardown", params: {} });
    expect(host.asked.at(-1)).toEqual({ jsonrpc: "2.0", id: 90, result: {} });
  });
});
