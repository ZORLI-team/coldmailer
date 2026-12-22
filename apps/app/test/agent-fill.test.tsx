// CR-154: "Fill in with your AI" on every screen an agent can fill in over
// MCP: how to connect it, the prompt made for that screen, and what to do
// when agent sign-in is not ready. Scripted network, fake values only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import guideWords from "../src/components/guide/messages.json";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { emptyWorkspace, HOME, MCP_ENDPOINT, resetHome, violations } from "./fixtures/home-page.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(resetHome.before);
afterEach(resetHome.after);

const FILL = "Fill in with your AI";

async function openFill(path: string) {
  renderAppAt(path);
  await userEvent.click(await screen.findByRole("button", { name: FILL }));
  return within(await screen.findByRole("dialog", { name: FILL }));
}

describe("Fill in with your AI", () => {
  for (const [path, asks] of [
    ["/start", /draft an offer from my product page.*draft a persona from that offer/],
    ["/offers/new", /draft an offer from my product page/],
    ["/personas/new", /draft a persona from my offer/],
    ["/sequences/new", /write a sequence of three short emails/],
    ["/companies/import", /preview this import/],
    ["/mailboxes/domains", /add my sending domain/],
    ["/mailboxes/connect", /connect a mailbox/],
    ["/campaigns/new", /draft an offer|create a draft campaign/],
  ] as const)
    it(`CR-154 ${path} gives the address to connect and its own prompt to copy`, async () => {
      installNetwork(emptyWorkspace());
      const user = userEvent.setup();
      const sheet = await openFill(path);
      expect(await sheet.findByText(MCP_ENDPOINT)).toBeTruthy();
      const prompt = sheet.getByText(asks).textContent;
      expect(await violations()).toEqual([]);
      const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      await user.click(sheet.getByRole("button", { name: "Copy prompt" }));
      expect(write).toHaveBeenLastCalledWith(prompt);
      await user.click(sheet.getByRole("button", { name: "Copy address" }));
      expect(write).toHaveBeenLastCalledWith(MCP_ENDPOINT);
    });

  it("CR-154 says when agent sign-in is not set up, and leads to where it is", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.connection]: () =>
          json(200, { endpoint: MCP_ENDPOINT, ready: false, problem: "not_configured" }),
      }),
    );
    const sheet = await openFill("/offers/new");
    await sheet.findByText("Agent sign-in is not set up yet");
    expect(sheet.queryByRole("button", { name: "Copy address" })).toBeNull();
    await userEvent.click(sheet.getByRole("link", { name: "Show me how to connect" }));
    expect(currentPath()).toBe("/settings/connect-agent");
    expect(screen.queryByRole("dialog", { name: FILL })).toBeNull();
  });

  it("CR-154 every prompt asks only for what the MCP tools do, and saves only once the person agrees", () => {
    const dir = join(process.cwd(), "../api/src/mcp/tools");
    const tools = readdirSync(dir)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .map((file) => readFileSync(join(dir, file), "utf8"))
      .join("\n");
    const needs: Record<string, string[]> = {
      "for.start": [
        "draft_offer_from_url",
        "create_offer",
        "draft_persona_from_offer",
        "create_persona",
        "list_sequence_templates",
        "start_sequence_from_template",
      ],
      "for.offer": ["draft_offer_from_url", "create_offer"],
      "for.persona": ["list_offers", "draft_persona_from_offer", "create_persona"],
      "for.sequence": ["list_sequence_templates", "create_sequence"],
      "for.companies": ["preview_import", "import_companies"],
      "for.domain": ["add_domain", "check_domain"],
      "for.personaEdit": ["get_persona", "update_persona"],
      "for.offerEdit": ["get_offer", "update_offer"],
      "for.sequenceEdit": ["get_sequence", "update_sequence"],
    };
    const prompts = Object.entries(guideWords).filter(([key]) => key.startsWith("for."));
    expect(prompts.map(([key]) => key).sort()).toEqual(Object.keys(needs).sort());
    for (const [key, prompt] of prompts) {
      for (const tool of needs[key] ?? []) expect(tools, key).toContain(`name: "${tool}"`);
      expect(prompt, key).not.toMatch(/\b(launch|approve|send (it|them|the))\b/i);
      if (key !== "for.domain") expect(prompt, key).toMatch(/once I agree/);
    }
  });
});
