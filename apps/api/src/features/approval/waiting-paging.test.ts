// CR-209: drafts that wait since the same moment are all listed when a
// caller pages with `cursor`; `before` names the time alone and skips them.
import { createDatabase, drafts } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { mailboxOf, team, waitingDraftIn } from "./fixtures/team.ts";

const api = useWebhooksApi();

describe("paging the drafts waiting in shared mailboxes", () => {
  it("AC-F030-1 lists each once, though they changed at the same time", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const waiting: string[] = [];
    for (let each = 0; each < 3; each += 1)
      waiting.push((await waitingDraftIn(t.workspaceId, shared.id)).draftId);

    // One change to all of them, so that they carry the same time.
    const status = "needs_approval";
    await createDatabase(env.DB).forWorkspace(t.workspaceId).update(drafts, { status });

    const seen: string[] = [];
    let path = "/v1/drafts/waiting?limit=1";
    for (let read = 0; read < 3; read += 1) {
      const response = await t.as(t.admin, path);
      const page = await response.json<{ items: { id: string }[]; nextCursor: string | null }>();
      seen.push(...page.items.map(({ id }) => id));
      if (page.nextCursor === null) break;
      path = `/v1/drafts/waiting?limit=1&cursor=${page.nextCursor}`;
    }
    expect(seen.sort()).toEqual(waiting.sort());
  });
});
