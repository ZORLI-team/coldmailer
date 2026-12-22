/**
 * A host for an agent card, as Claude or ChatGPT is one: the card's page in
 * jsdom, answering its handshake and recording what it asks for. jsdom's
 * top window is its own parent, so the card's messages arrive back at the
 * same window; the host answers on it. `context` and `capabilities` are the
 * handshake's; `answer` answers any other request, an Error refusing it. Fake
 * values only.
 */
import { JSDOM } from "jsdom";
import { renderNeedsYouCard } from "../src/mcp/cards/needs-you-page.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve));

export async function cardHost(options = {}) {
  const asked = [];
  const { capabilities = { openLinks: {}, serverTools: {} }, context = { theme: "light" } } =
    options;
  const answerTo = (message) =>
    message.method === "ui/initialize"
      ? { protocolVersion: "2026-01-26", hostCapabilities: capabilities, hostContext: context }
      : (options.answer?.(message) ?? {});
  const dom = new JSDOM(renderNeedsYouCard(), {
    runScripts: "dangerously",
    beforeParse(window) {
      Object.assign(window, {
        ResizeObserver: class {
          observe() {
            return undefined;
          }
        },
      });
      const deliver = (data) =>
        window.dispatchEvent(new window.MessageEvent("message", { data, source: window }));
      window.postMessage = (message) => {
        asked.push(message);
        if (message.id === undefined || message.method === undefined) return;
        const result = answerTo(message);
        queueMicrotask(() => {
          deliver({
            jsonrpc: "2.0",
            id: message.id,
            ...(result instanceof Error
              ? { error: { code: -32000, message: result.message } }
              : { result }),
          });
        });
      };
    },
  });
  await settle();
  const { window } = dom;
  /** The host sends a message; `source` is the host unless a test pretends otherwise. */
  const send = async (message, source = window) => {
    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { jsonrpc: "2.0", ...message },
        source: source,
      }),
    );
    await settle();
  };
  return {
    asked,
    document: window.document,
    send,
    result: (data) =>
      send({ method: "ui/notifications/tool-result", params: { structuredContent: data } }),
    click: async (selector) => {
      const target = window.document.querySelector(selector);
      if (target === null) throw new Error(`no ${selector}`);
      target.click();
      await settle();
    },
    words: () => (window.document.getElementById("card")?.textContent ?? "").replace(/\s+/g, " "),
  };
}
