// T-053: the campaign events are in the catalog (CL-EVENT-01, CL-EVENT-02),
// carry ids and states only, and the wake handler is registered under a
// stable name and handles a redelivery once (CL-EVENT-03).
import { CONTENT_FIELD_NAMES, findEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import { handlers } from "../../events/handlers/index.ts";
import {
  eventOf,
  handle,
  handlerDeps,
  provisionedWorkspace,
  useSend,
} from "../sequences/fixtures/sequences.ts";
import { CAMPAIGN_HANDLERS, enrollmentWaker } from "./handlers.ts";

useSend();

const TYPES = [
  ["campaign.created", 1],
  ["campaign.launched", 1],
  ["campaign.paused", 1],
  ["campaign.resumed", 1],
  ["campaign.archived", 1],
  ["campaign.batch_queued", 1],
  ["company.claimed", 1],
  ["enrollment.moved", 1],
  ["enrollment.stopped", 2],
] as const;

describe("campaign events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers the campaign events on the send topic, ids and states only", () => {
    for (const [type, version] of TYPES) {
      const definition = findEvent(type, version);
      expect(definition?.topic, type).toBe("send");
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    const claimed = findEvent("company.claimed", 1)?.schema;
    expect(
      claimed?.safeParse({ campaignId: newId("cmp"), companyId: null, enrollmentId: newId("enr") })
        .success,
    ).toBe(true);
    expect(
      claimed?.safeParse({
        campaignId: newId("cmp"),
        companyId: null,
        enrollmentId: newId("enr"),
        domain: "northwind.example",
      }).success,
    ).toBe(false);
  });

  it("CL-EVENT-03 the wake handler is registered for launch and resume, and a redelivery is handled once", async () => {
    expect(handlers.list().filter((entry) => entry.handler.startsWith("campaigns."))).toEqual([
      { type: "campaign.launched", handler: CAMPAIGN_HANDLERS.enrollmentsWoken },
      { type: "campaign.resumed", handler: CAMPAIGN_HANDLERS.enrollmentsWoken },
      { type: "campaign.archived", handler: CAMPAIGN_HANDLERS.enrollmentsStopped },
      { type: "campaign.batch_queued", handler: CAMPAIGN_HANDLERS.batchContinued },
    ]);
    const { workspaceId } = await provisionedWorkspace();
    const deps = handlerDeps();
    const event = eventOf("campaign.launched", workspaceId, {
      campaignId: newId("cmp"),
      sequenceId: newId("seq"),
    });
    const first = await handle(enrollmentWaker(deps), event);
    const again = await handle(enrollmentWaker(deps), event);
    expect([first.kind, again.kind]).toEqual(["processed", "skipped"]);
    expect(deps.runs$.woken).toEqual([]);
  });
});
