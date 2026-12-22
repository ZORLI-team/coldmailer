// T-092: the guide pieces every screen reuses (CR-114) in jsdom: the guide
// panel, the two-ways empty state, and the agent prompts, checked against the
// API's real MCP tools (an agent never sends, launches or approves).
import { BRAND } from "@ce/brand";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuidePanel } from "../src/components/guide/guide-panel.tsx";
import { TwoWays } from "../src/components/guide/two-ways.tsx";
import homeWords from "../src/routes/home/components/messages.json";

beforeEach(() => {
  window.localStorage.clear();
});

async function violations(root: Element = document.body): Promise<string[]> {
  const result = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

function copySpy() {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

describe("the guide pieces", () => {
  it("T-092 the guide panel says what, why and three steps, links the full guide, and folding it is remembered", async () => {
    const props = {
      id: "test",
      title: "How sending works",
      what: "What it is.",
      why: "Why it matters.",
      steps: ["One.", "Two.", "Three."] as const,
      href: "https://example.test/guide",
    };
    const first = render(<GuidePanel {...props} />);
    const panel = screen.getByRole("region", { name: "How sending works" });
    expect(within(panel).getByText("What it is.")).toBeTruthy();
    expect(within(panel).getByText("Why it matters.")).toBeTruthy();
    expect(
      within(panel)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["One.", "Two.", "Three."]);
    expect(
      within(panel)
        .getByRole("link", { name: "Read the full guide (opens in a new tab)" })
        .getAttribute("href"),
    ).toBe(props.href);
    expect(await violations(panel)).toEqual([]);
    const toggle = within(panel).getByRole("button", { name: "Hide How sending works" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(toggle);
    expect(within(panel).getByText("What it is.").closest("[hidden]")).not.toBeNull();
    first.unmount();
    render(<GuidePanel {...props} />);
    const again = screen.getByRole("region", { name: "How sending works" });
    expect(
      within(again)
        .getByRole("button", { name: "Show How sending works" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    await userEvent.click(within(again).getByRole("button", { name: "Show How sending works" }));
    expect(within(again).getByText("What it is.").closest("[hidden]")).toBeNull();
    expect(window.localStorage.getItem("ce-guide-test")).toBeNull();
  });

  it("T-092 an empty state offers both ways: the action here and the agent's prompt with Copy", async () => {
    render(
      <TwoWays
        title="No campaigns yet"
        text="A campaign needs an offer, a persona and a sequence."
        action={<button type="button">Start a campaign</button>}
        prompt={`In ${BRAND.name}, create a draft campaign.`}
      />,
    );
    expect(screen.getByRole("heading", { name: "No campaigns yet" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a campaign" })).toBeTruthy();
    expect(screen.getByText(`In ${BRAND.name}, create a draft campaign.`)).toBeTruthy();
    const writeText = copySpy();
    await userEvent.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(writeText).toHaveBeenCalledWith(`In ${BRAND.name}, create a draft campaign.`);
    expect(await violations()).toEqual([]);
  });

  it("T-092 every agent prompt asks only for what the API's MCP tools do, and never to send, launch or approve", () => {
    const toolDir = join(process.cwd(), "../api/src/mcp/tools");
    // Hand-written tools name themselves; a route's tool (CR-122) is its operation in snake case.
    const snake = (operation: string) => operation.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    const sources = readdirSync(toolDir)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .map((file) => readFileSync(join(toolDir, file), "utf8"));
    const named = new Set(
      sources.flatMap((source) =>
        [...source.matchAll(/name: "([a-z_]+)"/g)].map((match) => match[1]),
      ),
    );
    const routes = sources.flatMap((source) =>
      [...source.matchAll(/^ {2}(\w+): (?:read|write)\(/gm)].map((match) => snake(match[1] ?? "")),
    );
    const tools = new Set([...named, ...routes]);
    // No hand-written tool sends, launches, resumes or approves: those stay a person's click.
    expect([...named].filter((tool) => /send|launch|resume|approve/.test(tool ?? ""))).toEqual([]);
    const needs: Record<string, string[]> = {
      "prompt.mailbox": ["start_mailbox_connection"],
      "prompt.domain": ["add_domain", "check_domain"],
      "prompt.domain.any": ["add_domain", "check_domain"],
      "prompt.offer": ["draft_offer_from_url", "create_offer"],
      "prompt.domain.fix": ["check_domain", "list_domains"],
      "prompt.offer.any": ["draft_offer_from_url", "create_offer"],
      "prompt.persona": ["list_persona_templates", "start_persona_from_template"],
      "prompt.sequence": ["list_sequence_templates", "start_sequence_from_template"],
      "prompt.companies": ["preview_import", "import_companies"],
      "prompt.calibrate": ["start_calibration", "get_calibration", "mark_calibration_company"],
      "prompt.calibrate.any": [
        "list_personas",
        "start_calibration",
        "get_calibration",
        "mark_calibration_company",
      ],
      "prompt.campaign": ["create_campaign", "get_handoff_link"],
      "prompt.all": [
        "get_outreach_status",
        "list_mailboxes",
        "list_domains",
        "list_offers",
        "list_personas",
        "list_sequences",
        "list_companies",
        "list_campaigns",
        "get_handoff_link",
      ],
    };
    const prompts = Object.entries(homeWords).filter(([key]) => key.startsWith("prompt."));
    expect(prompts.map(([key]) => key).sort()).toEqual(Object.keys(needs).sort());
    for (const [key, prompt] of prompts) {
      for (const tool of needs[key] ?? []) expect(tools.has(tool), `${key}: ${tool}`).toBe(true);
      expect(prompt, key).not.toMatch(
        /\b(send|sends|approve|approves|resume)\b|\bsending(?! domain)/i,
      );
      // A launch is mentioned only as the person's own step.
      if (/launch/i.test(prompt))
        expect(prompt, key).toMatch(/I review it and launch it|Leave launching to me/);
    }
  });
});
