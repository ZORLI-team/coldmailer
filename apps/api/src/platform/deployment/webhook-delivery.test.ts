// T-091 (CR-114): the `webhook_secret` deployment check also says when the
// last verified BuildBase delivery was handled, for the setup wizard's live
// webhook status. Before any delivery it says nothing of one; a refused
// (unsigned) delivery does not count, and neither does an event the API
// acknowledges without handling (it leaves no mark). Local D1, the fake
// BuildBase, fake values only.
import { desc, eq, processedEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { MS_PER_MINUTE } from "@ce/core/time";
import { createEventRuntime } from "../../events/runtime.ts";
import { useDeploymentApi } from "../../http/routes/deployment/fixtures/deployment-api.ts";
import { WEBHOOK_HANDLER } from "../provisioning/index.ts";

const api = useDeploymentApi();

async function newestMark(): Promise<number | undefined> {
  const [row] = await createEventRuntime(env)
    .db.forInstance()
    .select(processedEvents, {
      where: eq(processedEvents.handler, WEBHOOK_HANDLER),
      orderBy: [desc(processedEvents.createdAt)],
      limit: 1,
    });
  return row?.createdAt;
}

describe("the webhook check's last delivery", () => {
  it("T-091 answers no last delivery until BuildBase's first verified delivery, then when the newest handled one was", async () => {
    const { admin } = await api.sessions();
    const before = await api.check(admin, "webhook_secret");
    expect(before.status).toBe("pass");
    expect(before.details).not.toHaveProperty("lastDeliveryAt");

    // An unsigned delivery is refused and is not a delivery seen.
    const workspace = api.workspace();
    const signed = await api.sign("workspace.created", { workspace });
    const headers = { ...signed.headers };
    delete headers["x-buildbase-signature"];
    expect((await api.deliver({ ...signed, headers })).status).toBe(401);
    expect((await api.check(admin, "webhook_secret")).details).not.toHaveProperty("lastDeliveryAt");

    // An event the API only acknowledges is not one it handled.
    expect((await api.send("webhook.test", {})).status).toBe(200);
    expect((await api.check(admin, "webhook_secret")).details).not.toHaveProperty("lastDeliveryAt");

    expect((await api.send("workspace.created", { workspace })).status).toBe(200);
    const first = await newestMark();
    expect(first).toEqual(expect.any(Number));
    expect((await api.check(admin, "webhook_secret")).details).toMatchObject({
      masked: `••••${api.fake.config.webhookSecret.slice(-4)}`,
      lastDeliveryAt: first,
    });

    api.clock.advance(MS_PER_MINUTE);
    expect((await api.send("workspace.deleted", { workspace })).status).toBe(200);
    const second = await newestMark();
    expect(second).toBeGreaterThan(first ?? Number.POSITIVE_INFINITY);
    expect((await api.check(admin, "webhook_secret")).details["lastDeliveryAt"]).toBe(second);
  });
});
