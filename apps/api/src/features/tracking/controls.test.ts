// T-058: tracking's controls through the API. The workspace level is the
// `tracking` settings section (off by default); campaigns and sequence steps
// set their own with `/v1/tracking/controls`. The mailboxes API harness's
// guard records each permission asked for. Fake ids and values only.
import { newId, type Id } from "@ce/core/ids";
import { auditLog, campaigns, sequences } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  checked,
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
} from "../mailboxes/fixtures/mailboxes-api.ts";

useMailboxesApi();

async function campaignAndSequence(workspaceId: Id<"ws">) {
  const sequenceId = newId("seq");
  const campaignId = newId("cmp");
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.insert(sequences, {
      id: sequenceId,
      name: "Payments",
      version: 1,
      createdBy: "usr_owner",
      updatedBy: "usr_owner",
    }),
    workspace.insert(campaigns, {
      id: campaignId,
      name: "Northwind",
      personaId: newId("prs"),
      personaVersion: 1,
      sequenceId,
      subjects: [],
      status: "draft",
      createdBy: "usr_owner",
      updatedBy: "usr_owner",
    }),
  ]);
  return { sequenceId, campaignId };
}

interface ControlJson {
  target: string;
  campaignId: string | null;
  sequenceId: string | null;
  position: number | null;
  opens: boolean | null;
  clicks: boolean | null;
  untrackedLinks: string[];
}

describe("tracking controls", () => {
  it("AC-F046-2 tracking is off by default: the workspace's tracking setting tracks neither opens nor clicks", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const response = await send("GET", "/v1/settings/tracking", member(workspaceId));
    expect(response.status).toBe(200);
    const { setting } = await response.json<{ setting: { value: object; source: string } }>();
    expect(setting.source).toBe("default");
    expect(setting.value).toMatchObject({
      enabled: false,
      opens: false,
      clicks: false,
      untrackedLinks: [],
    });
  });

  it("AC-F046-1 a campaign and a step set their own opens, clicks and untracked links; the list shows both", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const { sequenceId, campaignId } = await campaignAndSequence(workspaceId);
    const campaign = await send("PUT", `/v1/tracking/controls/campaigns/${campaignId}`, as, {
      opens: true,
      clicks: true,
      untrackedLinks: ["https://cal.example/*"],
    });
    expect(campaign.status).toBe(200);
    expect(checked).toContain("campaigns.launch");
    const step = await send("PUT", `/v1/tracking/controls/sequences/${sequenceId}/steps/2`, as, {
      opens: false,
      clicks: null,
    });
    expect(step.status).toBe(200);
    expect((await step.json<{ control: ControlJson }>()).control).toMatchObject({
      target: "step",
      sequenceId,
      position: 2,
      opens: false,
      clicks: null,
      untrackedLinks: [],
    });
    const again = await send("PUT", `/v1/tracking/controls/campaigns/${campaignId}`, as, {
      opens: null,
      clicks: true,
    });
    expect(again.status).toBe(200);

    const list = await send("GET", "/v1/tracking/controls", as);
    expect(list.status).toBe(200);
    expect(checked).toContain("resources.read");
    const { controls } = await list.json<{ controls: ControlJson[] }>();
    expect(controls).toHaveLength(2);
    expect(controls.find((row) => row.target === "campaign")).toMatchObject({
      campaignId,
      opens: null,
      clicks: true,
      untrackedLinks: [],
    });
    const audit = (await db().forWorkspace(workspaceId).select(auditLog)).filter(
      (row) => row.action === "tracking.controls_changed",
    );
    expect(audit.map((row) => row.subject)).toEqual([
      `campaign:${campaignId}`,
      `step:${sequenceId}:2`,
      `campaign:${campaignId}`,
    ]);
  });

  it("AC-F046-1 unknown campaigns and sequences, bad links and missing permissions are refused", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const { campaignId } = await campaignAndSequence(workspaceId);
    const unknown = await send("PUT", `/v1/tracking/controls/campaigns/${newId("cmp")}`, as, {
      opens: true,
      clicks: true,
    });
    expect(unknown.status).toBe(404);
    expect((await unknown.json<{ error: { code: string } }>()).error.code).toBe(
      "tracking.campaign_not_found",
    );
    const sequence = await send(
      "PUT",
      `/v1/tracking/controls/sequences/${newId("seq")}/steps/1`,
      as,
      { opens: true, clicks: true },
    );
    expect(sequence.status).toBe(404);
    for (const untrackedLinks of [["javascript:alert(1)"], ["cal.example"], ["https://a b"]]) {
      const bad = await send("PUT", `/v1/tracking/controls/campaigns/${campaignId}`, as, {
        opens: true,
        clicks: true,
        untrackedLinks,
      });
      expect(bad.status).toBe(400);
    }
    const other = await provisionedWorkspace();
    const foreign = await send(
      "PUT",
      `/v1/tracking/controls/campaigns/${campaignId}`,
      member(other.workspaceId),
      { opens: true, clicks: true },
    );
    expect(foreign.status).toBe(404);
    const denied = await send(
      "PUT",
      `/v1/tracking/controls/campaigns/${campaignId}`,
      { ...as, deny: "campaigns.launch" },
      { opens: true, clicks: true },
    );
    expect(denied.status).toBe(403);
  });
});
