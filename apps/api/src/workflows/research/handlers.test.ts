// T-048: `workspace.archived` stops the workspace's research runs
// (AC-F012-2, CR-027), once however often the event is delivered
// (CL-EVENT-03), with the archived event's correlation id (CL-EVENT-04).
import { createEvent, EVENT_CATALOG } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { eq, outboxEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { runHandler } from "../../events/run-handler.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import {
  clock,
  companyIn,
  db,
  northwindDomain,
  personaIn,
  provisionedWorkspace,
  queues,
  researchOf,
  starter,
  useResearch,
} from "./fixtures/research.ts";
import type { ResearchRuns } from "./runs.ts";
import { researchStopper } from "./handlers.ts";
import { startResearch } from "./start.ts";

useResearch();

describe("research handlers", () => {
  it("AC-F012-2 CL-EVENT-03 CL-EVENT-04 workspace.archived stops the workspace's running research once, ending its Workflows", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const persona = await personaIn(workspaceId);
    const stopped: string[] = [];
    const runs: ResearchRuns = {
      start: () => Promise.resolve(),
      stop: (runId) => {
        stopped.push(runId);
        return Promise.resolve();
      },
      isRunning: () => Promise.resolve(true),
    };
    const companies = [
      await companyIn(workspaceId, northwindDomain()),
      await companyIn(workspaceId, northwindDomain()),
    ];
    const params = [];
    for (const companyId of companies)
      params.push(
        await startResearch(
          { ...starter(), runs },
          {
            workspaceId,
            companyId,
            personaId: persona.id,
            actor: persona.actor,
            correlationId: newId("cor"),
          },
        ),
      );
    const event = createEvent(EVENT_CATALOG.workspaceArchived, {
      workspaceId,
      subject: workspaceId,
      actor: null,
      correlationId: newId("cor"),
      causationId: null,
      payload: { workspaceId },
    });
    const runtime = createEventRuntime(env, {
      now: () => clock.now(),
      producers: queues.producers,
    });
    const logger = createLogger({ correlationId: event.correlationId, sink: () => undefined });
    const handler = researchStopper({ runs: () => Promise.resolve(runs) });
    expect(await runHandler(runtime, event, handler, 1, logger)).toEqual({ kind: "processed" });
    expect(await runHandler(runtime, event, handler, 2, logger)).toEqual({ kind: "skipped" });

    expect(stopped.sort()).toEqual(params.map((each) => each.runId).sort());
    for (const companyId of companies) {
      const { brief } = await researchOf(workspaceId, companyId);
      expect(brief).toMatchObject({ status: "stopped", failureReason: "workspace_archived" });
    }
    const failed = await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, { where: eq(outboxEvents.type, "research.failed") });
    expect(failed).toHaveLength(2);
    for (const row of failed) {
      expect(row.correlationId).toBe(event.correlationId);
      expect(row.causationId).toBe(event.id);
      expect(row.payload).toMatchObject({ reason: "workspace_archived" });
    }
  });
});
