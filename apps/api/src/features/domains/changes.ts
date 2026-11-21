/**
 * Adding, editing and removing a sending domain (T-028 step 1). Each change
 * writes its row, the recheck schedule and an audit entry in one batch. A
 * new domain is checked at once (AC-F022-2, "on add"); if that check cannot
 * run, the domain stays pending and the recheck job checks it next.
 */
import { SENDING_DOMAINS_MAX } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { auditLog, eq, sendingDomains, type ScopedRepository } from "@ce/db";
import type { Change, DomainsContext } from "./context.ts";
import { DOMAIN_ERRORS } from "./errors.ts";
import { normalizeDomain, normalizeSelector, subjectOf } from "./model.ts";
import { runCheck } from "./run-check.ts";
import {
  listDomains,
  requireDomain,
  scheduleRecheck,
  unscheduleRecheck,
  type DomainRow,
} from "./store.ts";

function audit(
  repository: ScopedRepository,
  change: Change,
  action: string,
  id: string,
  before: object | null,
  after: object | null,
) {
  return repository.insert(auditLog, {
    actor: change.actor,
    action,
    subject: subjectOf(id),
    before,
    after,
    correlationId: change.correlationId,
  });
}

function selectorOf(input: string | null | undefined): string | null {
  if (input === undefined || input === null || input.trim() === "") return null;
  const selector = normalizeSelector(input);
  if (selector === null)
    throw new AppError(CORE_ERRORS.invalidInput, {
      details: { issues: ["dkimSelector: DNS labels such as google or s1"] },
    });
  return selector;
}

export async function addDomain(
  context: DomainsContext,
  input: { domain: string; dkimSelector?: string | null | undefined },
  change: Change,
): Promise<DomainRow> {
  const { db } = context.runtime;
  const domain = normalizeDomain(input.domain);
  if (domain === null)
    throw new AppError(DOMAIN_ERRORS.invalid, { details: { domain: input.domain } });
  const dkimSelector = selectorOf(input.dkimSelector);
  if ((await listDomains(db, change.workspaceId)).length >= SENDING_DOMAINS_MAX)
    throw new AppError(DOMAIN_ERRORS.limitReached, { details: { max: SENDING_DOMAINS_MAX } });
  const id: Id<"dom"> = context.runtime.newId("dom");
  const repository = db.forWorkspace(change.workspaceId);
  const uow = repository.unitOfWork();
  uow.add(
    repository.insert(sendingDomains, {
      id,
      domain,
      dkimSelector,
      status: "pending",
      checks: null,
      checkedAt: null,
      failingSince: null,
      addedBy: change.actor,
    }),
  );
  const now = context.runtime.now();
  for (const query of scheduleRecheck(db, { id, workspaceId: change.workspaceId }, now))
    uow.add(query);
  uow.add(audit(repository, change, "domain.added", id, null, { domain, dkimSelector }));
  try {
    await uow.commit();
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(DOMAIN_ERRORS.alreadyAdded, { details: { domain }, cause: error });
    throw error;
  }
  return runCheck(context, await requireDomain(db, change.workspaceId, id), "added", change);
}

/** Names the DKIM selector to check (null: the usual ones), then checks again. */
export async function setSelector(
  context: DomainsContext,
  id: string,
  input: string | null,
  change: Change,
): Promise<DomainRow> {
  const { db } = context.runtime;
  const row = await requireDomain(db, change.workspaceId, id);
  const dkimSelector = selectorOf(input);
  const repository = db.forWorkspace(change.workspaceId);
  const uow = repository.unitOfWork();
  uow.add(repository.update(sendingDomains, { dkimSelector }, eq(sendingDomains.id, row.id)));
  uow.add(
    audit(
      repository,
      change,
      "domain.selector_changed",
      row.id,
      { dkimSelector: row.dkimSelector },
      { dkimSelector },
    ),
  );
  await uow.commit();
  return runCheck(context, await requireDomain(db, change.workspaceId, id), "on_demand", change);
}

export async function removeDomain(
  context: DomainsContext,
  id: string,
  change: Change,
): Promise<void> {
  const { db } = context.runtime;
  const row = await requireDomain(db, change.workspaceId, id);
  const repository = db.forWorkspace(change.workspaceId);
  const uow = repository.unitOfWork();
  uow.add(repository.delete(sendingDomains, eq(sendingDomains.id, row.id)));
  uow.add(unscheduleRecheck(db, row.id));
  uow.add(audit(repository, change, "domain.removed", row.id, { domain: row.domain }, null));
  await uow.commit();
}
