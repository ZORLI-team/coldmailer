/**
 * Runs a domain's checks and keeps the result (AC-F022-2): the row's
 * status, checks and times, its next place in the daily recheck schedule,
 * and `domain.checked` in one batch. When the domain starts failing (it was
 * passing or pending), `domain.failed` names its mailboxes, whose sends stay
 * paused (`sendingAllowed`) until it passes again, and whose owners are told.
 * An inconclusive check (a lookup failed) keeps the domain's status.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import { eq, sendingDomains } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { Change, DomainsContext } from "./context.ts";
import { checkBlocklists } from "./dns/blocklists.ts";
import { checkDomain, outcomeOf, type CheckOutcome } from "./dns/checks.ts";
import { mailboxesOn, selectorsFor } from "./mailboxes.ts";
import { failedRecords, subjectOf, type CheckTrigger, type DomainStatus } from "./model.ts";
import { nextCheckAt, requireDomain, scheduleRecheck, type DomainRow } from "./store.ts";

/** What a check needs: the runtime, a logger and the resolver. */
export type CheckContext = Pick<DomainsContext, "runtime" | "logger" | "resolver">;

function eventOf(
  context: CheckContext,
  change: Change,
  domainId: string,
  type: "domain.checked" | "domain.failed",
  payload: Record<string, unknown>,
): EventInput {
  const { runtime } = context;
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId: change.workspaceId,
      subject: subjectOf(domainId),
      actor: change.actor,
      correlationId: change.correlationId,
      causationId: change.causationId ?? null,
      payload,
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

function statusAfter(previous: DomainStatus, outcome: CheckOutcome): DomainStatus {
  return outcome === "inconclusive" ? previous : outcome;
}

export async function runCheck(
  context: CheckContext,
  row: DomainRow,
  trigger: CheckTrigger,
  change: Change,
): Promise<DomainRow> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const workspaceId = change.workspaceId;
  const mailboxes = await mailboxesOn(db, workspaceId, row.domain);
  const [records, blocklists] = await Promise.all([
    checkDomain(context.resolver, row.domain, selectorsFor(row.dkimSelector, mailboxes)),
    checkBlocklists(context.resolver, row.domain),
  ]);
  const checks = { ...records, blocklists };
  const outcome = outcomeOf(checks);
  const status = statusAfter(row.status, outcome);
  const now = runtime.now();
  const startsFailing = status === "failing" && row.status !== "failing";
  const failingSince = status === "failing" ? (startsFailing ? now : row.failingSince) : null;
  const repository = db.forWorkspace(workspaceId);
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      sendingDomains,
      { status, checks, checkedAt: now, failingSince },
      eq(sendingDomains.id, row.id),
    ),
  );
  for (const query of scheduleRecheck(
    db,
    { id: row.id, workspaceId },
    // Records just written may be missing from the resolver's memory for a while (CR-221).
    nextCheckAt(
      now,
      outcome === "inconclusive" || (trigger === "records_written" && outcome !== "passing"),
    ),
  ))
    uow.add(query);
  const failed = failedRecords(checks);
  const events = [
    eventOf(context, change, row.id, "domain.checked", {
      domainId: row.id,
      status: outcome,
      trigger,
      failed,
    }),
  ];
  if (startsFailing)
    events.push(
      eventOf(context, change, row.id, "domain.failed", {
        domainId: row.id,
        failed,
        mailboxIds: mailboxes.map((mailbox) => mailbox.id),
      }),
    );
  await commitAndDispatch(runtime, uow, events, logger);
  logger.info("sending domain checked", { domainId: row.id, outcome, trigger, failed });
  return requireDomain(db, workspaceId, row.id);
}
