// T-078: saving BuildBase's webhook signing secret runs the provisioning
// backfill once, and the secret is saved whatever the backfill meets.
import { describe, expect, it } from "vitest";
import { storedWorkspace } from "../../../platform/provisioning/index.ts";
import { WEBHOOK_PATH, workspaceRows } from "../webhooks/buildbase/fixtures/webhooks-api.ts";
import { db, provisioned, useBackfillApi } from "./fixtures/backfill-api.ts";

const api = useBackfillApi();

describe("saving the webhook signing secret", () => {
  const save = (session: string) =>
    api.call(`${WEBHOOK_PATH}/secret`, session, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: api.fake.config.webhookSecret }),
    });

  it("AC-F012-1 T-078 runs the backfill once, provisioning the workspaces created before it", async () => {
    const { admin } = await api.sessions();
    const [first, second] = [api.workspace(), api.workspace()];
    const listedBefore = api.fake.requestsTo("/api/v1/public/workspaces").length;
    expect((await save(admin)).status).toBe(200);
    expect(api.fake.requestsTo("/api/v1/public/workspaces").length - listedBefore).toBe(1);
    for (const ws of [first, second]) {
      const { workspaceId } = await provisioned(ws._id);
      const rows = await workspaceRows(workspaceId);
      expect(rows.events.map((row) => row.type)).toEqual(["workspace.provisioned"]);
    }
  });

  it("T-078 saves the secret even when the backfill cannot reach BuildBase, and logs the code", async () => {
    const { admin } = await api.sessions();
    await api.backfill(admin); // caches the service credential
    const ws = api.workspace();
    api.fake.config.orgTokenOnPublicRoutes = false;
    let response: Response;
    try {
      response = await save(admin);
    } finally {
      api.fake.config.orgTokenOnPublicRoutes = true;
    }
    expect(response.status).toBe(200);
    expect(await storedWorkspace(db(), ws._id)).toBeNull();
    const warning = api.logs.find(
      (log) => log.line["msg"] === "provisioning backfill after saving the webhook secret failed",
    );
    expect(warning).toMatchObject({ level: "warn", line: { code: "buildbase.api_token_refused" } });
  });
});
