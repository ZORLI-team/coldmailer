/**
 * Research's event handlers, registered in `src/events/handlers/index.ts`:
 *
 * - `workspace.archived` (AC-F012-2, CR-027): the workspace's runs stop:
 *   each running brief is marked `stopped` with `research.failed`
 *   (`workspace_archived`) in the handler's batch, and its Workflow is
 *   ended. Each step also asks `isWorkspaceActive` first, so a run this
 *   handler misses stops at its next step.
 * - `research.completed` (AC-F031-1, CR-058): `research_finished` tells who
 *   started the run (the workspace's admins when the system did), with the
 *   company's name, what was kept, and whether it is thin and waits for review.
 */
import { APP_ROUTES, routeOf } from "@ce/core/app-routes";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { companies, eq } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import {
  notificationHandler,
  type Notification,
  type NotifyDepsSource,
} from "../../features/notifications/index.ts";
import { workerResearchRuns } from "./deps.ts";
import { RESEARCH_THIN_REASONS } from "./events.ts";
import type { ResearchRuns } from "./runs.ts";
import { endQuery, runningBriefs } from "./store.ts";

export const RESEARCH_HANDLERS = Object.freeze({
  workspaceArchived: "research.workspace_archived",
  finished: "notifications.research_finished",
});

export interface ResearchHandlerDeps {
  runs(logger: Logger): Promise<ResearchRuns>;
}

const workerDeps: ResearchHandlerDeps = Object.freeze({ runs: workerResearchRuns });

const archivedPayload = z.object({ workspaceId: idSchema("ws") });

export function researchStopper(deps: ResearchHandlerDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: RESEARCH_HANDLERS.workspaceArchived,
    async handle(event: EventEnvelope, context: HandlerContext) {
      parseWith(archivedPayload, event.payload, { source: "workspace.archived payload" });
      const running = await runningBriefs(context.repository);
      if (running.length === 0) return;
      const runs = await deps.runs(context.logger);
      for (const brief of running) {
        await runs.stop(brief.runId);
        context.add(
          endQuery(context.repository, brief, "stopped", "workspace_archived", context.now()),
        );
        context.emit(
          context.followUp("research.failed", {
            subject: `company:${brief.companyId}`,
            payload: {
              companyId: brief.companyId,
              personaId: brief.personaId,
              personaVersion: brief.personaVersion,
              runId: brief.runId,
              reason: "workspace_archived",
            },
          }),
        );
      }
      context.logger.info("research runs stopped", { runs: running.length });
    },
  } satisfies EventHandler);
}

const completedPayload = z.object({
  companyId: idSchema("co"),
  thin: z.boolean(),
  thinReason: z.enum(RESEARCH_THIN_REASONS).nullable(),
  pagesRead: z.number().int().nonnegative(),
  evidence: z.number().int().nonnegative(),
});

const THIN_WORDS: Readonly<Record<(typeof RESEARCH_THIN_REASONS)[number], string>> = {
  blocked_by_robots: "its robots.txt keeps us off its pages",
  blocked: "its site refused us",
  unreachable: "its site could not be read",
  little_text: "its pages say very little",
  no_evidence: "no quote from its pages could be checked",
};

const plural = (count: number, word: string) => `${String(count)} ${word}${count === 1 ? "" : "s"}`;

/** `research_finished` for a completed run: to who started it, with what was kept. */
export async function researchFinished(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const payload = parseWith(completedPayload, event.payload, {
    source: "research.completed payload",
  });
  const [company] = await context.repository.select(companies, {
    where: eq(companies.id, payload.companyId),
    limit: 1,
  });
  const name = company?.name ?? company?.domain ?? "A company";
  const message =
    payload.thinReason === null
      ? `${name} is researched: ${plural(payload.evidence, "quote")} from ${plural(payload.pagesRead, "page")}, each checked against the saved page.`
      : `Research on ${name} is thin: ${THIN_WORDS[payload.thinReason]}. It waits for your review.`;
  return {
    kind: "research_finished",
    audience: { kind: "people", userIds: [event.actor] },
    data: {
      title: payload.thin ? "Research needs a look" : "Research finished",
      message,
      link: routeOf(APP_ROUTES.company, payload.companyId),
    },
  };
}

export const researchNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(RESEARCH_HANDLERS.finished, researchFinished, source);
