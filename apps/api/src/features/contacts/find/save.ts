/**
 * The writes of one contact finding (F-039): the new people, the addresses
 * they get (not an invalid one, nor one another person has), the address a
 * known person without one gets, and every check's row, in one batch
 * (AC-F039-1, AC-F039-4). What it works on is planned by `find.ts`.
 * An address on the suppression list is never added back (CR-139): finding
 * someone who unsubscribed or bounced adds no one.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { contacts, eq, type PersonNotSaved, type ResearchPage, inJsonList } from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import type { DnsResolver } from "../../domains/index.ts";
import type { PageCache } from "../../../workflows/research/fetch/cache.ts";
import { patternCheck, runChecks, type CheckDeps } from "../checks/run.ts";
import type { EmailSource } from "../checks/verdict.ts";
import { emailRowOf, saveEmailQuery, type ContactEmailRow, type ContactRow } from "../store.ts";
import { isSuppressed } from "../../suppression/index.ts";
import { nameParts } from "./names.ts";
import type { LearnedPattern } from "./patterns.ts";

export type { ResearchPage };

export interface FindContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  /** Research's R2 page cache: the saved pages. */
  readonly pages: Pick<PageCache, "stored">;
  readonly resolver: DnsResolver;
}

export interface FindInput {
  readonly workspaceId: Id<"ws">;
  readonly companyId: Id<"co">;
  readonly personaId: string;
  readonly personaVersion: number;
  /** The research run, or null when a person asked. */
  readonly runId: string | null;
  readonly actor: string | null;
  /** The time zone the people work in, when research found it (CR-186). */
  readonly timeZone?: string | null;
}

export interface FindSummary {
  readonly peopleAdded: number;
  readonly checked: number;
  readonly valid: number;
  /** People an agent named who were not saved, with why (CR-257). */
  readonly notSaved: readonly PersonNotSaved[];
}

/** What the writes came to, with the new people whose address another person has. */
type Saved = Omit<FindSummary, "notSaved"> & { readonly inUse: readonly Target[] };

/** Who a person contact finding adds was added by, when no member started the run. */
export const CONTACT_FINDING_ACTOR = "contact-finding";

export interface Target {
  /** The `ct_` id of an existing person, or null for a new one. */
  readonly contactId: Id<"ct"> | null;
  readonly name: string;
  readonly title: string | null;
  /** Null when no page shows one and no pattern makes one (CR-172). */
  readonly address: string | null;
  /** The company's page that names them, or null. */
  readonly foundOn: string | null;
  readonly source: EmailSource;
  readonly detail: string | null;
}

export interface Plan {
  readonly known: readonly ContactRow[];
  readonly rows: ReadonlyMap<string, ContactEmailRow>;
  readonly learned: LearnedPattern | null;
  readonly targets: readonly Target[];
  /** The shared inbox to offer those left without an address, or null. */
  readonly shared: string | null;
  readonly recheck: readonly { person: ContactRow; source: EmailSource; detail: string | null }[];
  readonly deps: CheckDeps;
}

export async function save(context: FindContext, input: FindInput, plan: Plan): Promise<Saved> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(input.workspaceId);
  const addresses = [
    ...plan.targets.flatMap((target) => target.address ?? []),
    ...plan.recheck.map((each) => each.person.email ?? ""),
  ];
  const taken = new Set(
    addresses.length === 0
      ? []
      : (await workspace.select(contacts, { where: inJsonList(contacts.email, addresses) })).map(
          (row) => row.email,
        ),
  );
  const uow = workspace.unitOfWork();
  const now = runtime.now();
  const timeZone = input.timeZone ?? null;
  let checked = 0;
  let valid = 0;
  let added = 0;
  const inUse: Target[] = [];
  const record = async (
    contactId: string,
    address: string,
    name: string | null,
    source: EmailSource,
    detail: string | null,
  ) => {
    const existing = plan.rows.get(address) ?? (await emailRowOf(workspace, address));
    const result = await runChecks(plan.deps, {
      address,
      source,
      pattern: patternCheck(plan.learned, name, address),
      ...(existing === null ? {} : { last: existing.checks }),
    });
    uow.add(
      saveEmailQuery(workspace, existing, {
        address,
        contactId,
        companyId: input.companyId,
        domain: address.slice(address.lastIndexOf("@") + 1),
        source,
        sourceDetail: detail,
        pattern: plan.learned?.pattern ?? null,
        status: result.status,
        reason: result.reason,
        checks: result.checks,
        foundAt: existing?.foundAt ?? now,
        checkedAt: now,
        runId: input.runId,
      }),
    );
    checked += 1;
    if (result.status === "valid") valid += 1;
    return result.status;
  };
  /** The target's address once checked: null when it has none or it is invalid. */
  const checkedAddress = async (target: Target, contactId: string) => {
    if (target.address === null) return null;
    const { address, name, source, detail } = target;
    return (await record(contactId, address, name, source, detail)) === "invalid" ? null : address;
  };
  for (const target of plan.targets) {
    if (target.address !== null) {
      if (taken.has(target.address)) {
        if (target.contactId === null) inUse.push(target);
        continue;
      }
      taken.add(target.address);
      if (await isSuppressed(runtime.db, target.address)) continue;
    }
    const contactId = target.contactId ?? runtime.newId("ct");
    const email = await checkedAddress(target, contactId);
    const place = { foundOn: target.foundOn, sharedAddress: email === null ? plan.shared : null };
    if (target.contactId !== null) {
      const fields = email === null ? place : { email, ...place };
      uow.add(workspace.update(contacts, fields, eq(contacts.id, target.contactId)));
      continue;
    }
    added += 1;
    uow.add(
      workspace.insert(contacts, {
        id: contactId,
        companyId: input.companyId,
        email,
        name: target.name,
        firstName: nameParts(target.name)?.first ?? null,
        title: target.title,
        timeZone,
        status: "new",
        importId: null,
        addedBy: input.actor ?? CONTACT_FINDING_ACTOR,
        ...place,
      }),
    );
  }
  if (timeZone !== null)
    // Never over one a person or an import gave.
    for (const person of plan.known.filter((each) => each.timeZone === null))
      uow.add(workspace.update(contacts, { timeZone }, eq(contacts.id, person.id)));
  for (const { person, source, detail } of plan.recheck)
    if (person.email !== null) await record(person.id, person.email, person.name, source, detail);
  await uow.commit();
  logger.info("contacts found", { companyId: input.companyId, added, checked, valid });
  return { peopleAdded: added, checked, valid, inUse };
}
