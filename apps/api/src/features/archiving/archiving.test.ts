// CR-123 FLOW-9: personas, sequences and companies can be archived and
// restored. Lists leave archived items out unless `?archived=true`; an item
// a campaign that is not archived uses (or a company it holds) is refused
// with `archive.in_use`; each change is audited and announced.
import { auditLog, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  eventsOf,
  launchedCampaign,
  send,
  useRecordedWorkflows,
  useReview,
} from "../campaigns/fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

type As = Awaited<ReturnType<typeof launchedCampaign>>["as"];

async function listed(as: As, path: string, archived = false): Promise<string[]> {
  const response = await send("GET", `${path}${archived ? "?archived=true" : ""}`, as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: { id: string }[] }>()).items.map((item) => item.id);
}

async function refusal(response: Response) {
  return { status: response.status, body: await response.json() };
}

describe("archiving personas, sequences and companies", () => {
  it("CR-123 FLOW-9 refuses what a running campaign uses or holds, with the reason", async () => {
    const setUp = await launchedCampaign();
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(approved.status).toBe(200);
    const inUse = { status: 409, body: { error: { code: "archive.in_use" } } };
    expect(
      await refusal(await send("POST", `/v1/personas/${setUp.persona.id}/archive`, setUp.as)),
    ).toMatchObject({ ...inUse, body: { error: { details: { reason: "campaign" } } } });
    expect(
      await refusal(await send("POST", `/v1/sequences/${setUp.sequenceId}/archive`, setUp.as)),
    ).toMatchObject(inUse);
    expect(
      await refusal(await send("POST", `/v1/companies/${setUp.companyId}/archive`, setUp.as)),
    ).toMatchObject(inUse);
    expect(await listed(setUp.as, "/v1/personas")).toContain(setUp.persona.id);
  });

  it("CR-123 FLOW-9 once the campaign is archived, hides the item from lists until restored", async () => {
    const setUp = await launchedCampaign();
    expect(
      (await send("POST", `/v1/campaigns/${setUp.campaign.id}/archive`, setUp.as)).status,
    ).toBe(200);
    for (const [path, id] of [
      ["/v1/personas", setUp.persona.id],
      ["/v1/sequences", setUp.sequenceId],
      ["/v1/companies", setUp.companyId],
    ] as const) {
      const archived = await send("POST", `${path}/${id}/archive`, setUp.as);
      expect(archived.status, path).toBe(200);
      const state = await archived.json<{ id: string; archivedAt: number | null }>();
      expect(state.id, path).toBe(id);
      expect(state.archivedAt, path).toBeTypeOf("number");
      expect(await listed(setUp.as, path), path).not.toContain(id);
      expect(await listed(setUp.as, path, true), path).toContain(id);
      const shown = await send("GET", `${path}/${id}`, setUp.as);
      expect((await shown.json<{ archivedAt?: number }>()).archivedAt, path).toBeTypeOf("number");
      const restored = await send("POST", `${path}/${id}/restore`, setUp.as);
      expect(await restored.json(), path).toMatchObject({ id, archivedAt: null });
      expect(await listed(setUp.as, path), path).toContain(id);
    }
    const kinds = (await eventsOf(setUp.workspaceId, "item.archived")).map(
      (event) => event.payload["kind"],
    );
    expect(kinds).toEqual(["persona", "sequence", "company"]);
    expect(await eventsOf(setUp.workspaceId, "item.restored")).toHaveLength(3);
    const audit = await db()
      .forWorkspace(setUp.workspaceId)
      .select(auditLog, { where: eq(auditLog.subject, `persona:${setUp.persona.id}`) });
    expect(audit.map((entry) => [entry.action, entry.actor])).toEqual([
      ["persona.archived", setUp.as.userId],
      ["persona.restored", setUp.as.userId],
    ]);
  });

  it("CR-123 FLOW-9 archiving needs the permission that edits the item", async () => {
    const setUp = await launchedCampaign();
    const reader = { ...setUp.as, deny: "offers.update" as const };
    const refused = await send("POST", `/v1/personas/${setUp.persona.id}/archive`, reader);
    expect(refused.status).toBe(403);
    const unknown = await send(
      "POST",
      "/v1/sequences/seq_01JZZZZZZZZZZZZZZZZZZZZZZZ/archive",
      setUp.as,
    );
    expect(unknown.status).toBe(404);
  });
});
