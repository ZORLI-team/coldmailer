// CR-150: get_outreach_status answers in one call what took an agent eight:
// each setup step's state in Home's order, the next one with its tools and
// screen, what waits for a person, and each campaign's numbers. Against the
// fake BuildBase; fake values only, nothing is sent.
import { MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { answered, APP, OFFER, outreachTeam } from "../fixtures/outreach.ts";
import { agentToolsOf } from "./index.ts";

const api = useWebhooksApi();

interface Status {
  steps: { step: string; state: string; tools: string[]; app_url: string }[];
  nextStep: { step: string } | null;
  waiting: Record<string, unknown>;
  campaigns: unknown[];
  unavailable: string[];
}

describe("get_outreach_status", () => {
  it("CR-150 a new workspace: every step to do, the mailbox first, nothing waiting", async () => {
    const t = await outreachTeam(api);
    const status = (await answered(
      api,
      t.ownerToken,
      "get_outreach_status",
      {},
    )) as unknown as Status;
    expect(status.steps.map((step) => [step.step, step.state])).toEqual([
      ["connect_mailbox", "todo"],
      ["sending_domain", "todo"],
      ["offer", "todo"],
      ["persona", "todo"],
      ["sequence", "todo"],
      ["companies", "todo"],
      ["launch_campaign", "todo"],
    ]);
    expect(status.nextStep).toMatchObject({
      step: "connect_mailbox",
      app_url: `${APP}/mailboxes/connect`,
    });
    expect(status.waiting).toEqual({
      threadsNeedingReply: 0,
      firstEmailsToReview: 0,
      moreFirstEmails: false,
      tasksNeedingYou: 0,
      mailboxesSignedOut: [],
      domainsFailing: [],
    });
    expect(status.campaigns).toEqual([]);
    expect(status.unavailable).toEqual([]);
  });

  it("CR-150 a step is done once the workspace has it, and every tool a step names exists", async () => {
    const t = await outreachTeam(api);
    await answered(api, t.ownerToken, "create_offer", { offer: OFFER });
    const status = (await answered(
      api,
      t.ownerToken,
      "get_outreach_status",
      {},
    )) as unknown as Status;
    expect(status.steps.find((step) => step.step === "offer")?.state).toBe("done");
    const tools = agentToolsOf(api.app).map((tool) => tool.name);
    for (const step of status.steps) for (const name of step.tools) expect(tools).toContain(name);
    expect(tools.length).toBeLessThanOrEqual(MCP_TOOLS_MAX);
  });
});
