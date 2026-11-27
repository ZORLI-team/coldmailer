/**
 * The demo writers: each turns part of the running example into rows, through the scoped
 * repository only. The seed runs `DEMO_WRITERS` in order and commits what they return as one D1
 * batch, so a seed lands whole or not at all. A feature that adds a table for part of the
 * example (offers, personas, companies, contacts, threads, accounts) adds one writer here.
 */
import { DOMAIN_RECHECK_HOURS } from "@ce/core/constants";
import { createEvent, EVENT_CATALOG } from "@ce/core/events";
import { createIdFactory, type Id, type IdFactory } from "@ce/core/ids";
import {
  and,
  auditLog,
  eq,
  inArray,
  mailboxCredentials,
  mailboxes,
  resourceScopes,
  sendingDomainRechecks,
  sendingDomains,
  settings,
  type Database,
  type ScopedQuery,
  type UnitOfWork,
} from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import type { DemoTarget } from "./target.ts";
import { accountsWriter } from "./accounts-writer.ts";
import { anglesWriter } from "./angles-writer.ts";
import { campaignsWriter } from "./campaigns-writer.ts";
import { companiesWriter } from "./companies-writer.ts";
import { contactEmailsWriter } from "./contact-emails-writer.ts";
import { draftsWriter } from "./drafts-writer.ts";
import { fitWriter } from "./fit-writer.ts";
import { inboxWriter } from "./inbox-writer.ts";
import { modelsWriter } from "./models-writer.ts";
import { offersWriter } from "./offers-writer.ts";
import { personasWriter } from "./personas-writer.ts";
import { researchWriter } from "./research-writer.ts";
import { resultsWriter } from "./results-writer.ts";
import { reviewWriter } from "./review-writer.ts";
import { sequencesWriter } from "./sequences-writer.ts";
import { teamMailboxesWriter } from "./team-mailboxes-writer.ts";
import { threadsWriter } from "./threads-writer.ts";
import { triageWriter } from "./triage-writer.ts";
import type { DemoData } from "./types.ts";
/** The actor the seed's rows, audit entries and events name. */
export const DEMO_ACTOR = "demo-seed";
/** Section keys of the workspace records, as provisioning (T-015) writes them. */
export const DIRECTORY_SECTION_PREFIX = "workspace_directory:";
export const WORKSPACE_SECTION = "workspace";
export interface DemoWriteContext {
  db: Database;
  uow: UnitOfWork;
  workspaceId: Id<"ws">;
  /** False when the workspace was provisioned before (by BuildBase or an earlier seed). */
  newWorkspace: boolean;
  target: DemoTarget;
  data: DemoData;
  now: number;
  correlationId: Id<"cor">;
  newId: IdFactory;
}
export interface DemoWriter {
  name: string;
  /** Adds its changes to the batch and says how many rows they insert (outbox rows included). */
  write(context: DemoWriteContext): number;
}
function add(context: DemoWriteContext, queries: readonly ScopedQuery<unknown>[]): void {
  for (const query of queries) context.uow.add(query);
}

/**
 * Provisions the workspace the way a BuildBase webhook does: the directory
 * entry, the workspace record, an audit entry and `workspace.provisioned`.
 * A workspace that is already provisioned is left as it is.
 */
export const workspaceWriter: DemoWriter = {
  name: "workspace",
  write(context) {
    if (!context.newWorkspace) return 0;
    const { db, workspaceId, target, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const record = {
      buildBaseWorkspaceId: target.buildBaseWorkspaceId,
      status: "active",
      provisionedAt: now,
      archivedAt: null,
    };
    add(context, [
      db.forInstance().insert(settings, {
        section: `${DIRECTORY_SECTION_PREFIX}${target.buildBaseWorkspaceId}`,
        value: { workspaceId },
        updatedBy: DEMO_ACTOR,
      }),
      workspace.insert(settings, {
        section: WORKSPACE_SECTION,
        value: record,
        updatedBy: DEMO_ACTOR,
      }),
      workspace.insert(auditLog, {
        actor: DEMO_ACTOR,
        action: "workspace.provisioned",
        subject: `workspace:${workspaceId}`,
        before: null,
        after: record,
        correlationId: context.correlationId,
      }),
    ]);
    context.uow.emit(
      createEvent(
        EVENT_CATALOG.workspaceProvisioned,
        {
          workspaceId,
          subject: workspaceId,
          actor: DEMO_ACTOR,
          correlationId: context.correlationId,
          causationId: null,
          payload: { workspaceId },
        },
        { newId: context.newId, now: () => now },
      ),
    );
    // The directory entry, the workspace record, the audit entry and the outbox row.
    return 4;
  },
};
/**
 * Ownership (T-016) of the offer and the persona: shared with the workspace,
 * owned by the workspace's owner. Rewritten on every seed, so it ends the
 * same however often the seed runs.
 */
export const ownershipWriter: DemoWriter = {
  name: "ownership",
  write(context) {
    const { db, workspaceId, target, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const resources = [
      { resourceType: "offer", resourceId: data.offer.id },
      { resourceType: "persona", resourceId: data.persona.id },
    ];
    add(context, [
      workspace.delete(
        resourceScopes,
        inArray(
          resourceScopes.resourceId,
          resources.map((resource) => resource.resourceId),
        ),
      ),
      workspace.insert(
        resourceScopes,
        resources.map((resource) => ({
          ...resource,
          ownerId: target.ownerId,
          scope: "shared" as const,
          state: "active" as const,
        })),
      ),
    ]);
    return resources.length;
  },
};
/** The demo's sending mailbox id: the same on every run. */
export function demoMailboxId(): Id<"mbx"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(1) })("mbx");
}
/** The demo's SMTP and IMAP servers; `.example` names reach nothing. */
export const DEMO_MAIL_SERVERS = Object.freeze({
  smtp: { host: "smtp.mail.example", port: 465 },
  imap: { host: "imap.mail.example", port: 993 },
});
/**
 * The mailbox the demo mail is sent from (T-023): the owner's own address,
 * connected with SMTP and IMAP and shared with the workspace. Its password
 * is not stored (the demo never sends), so a real send would ask to
 * reconnect it first. Rewritten on every seed.
 */
export const mailboxWriter: DemoWriter = {
  name: "mailboxes",
  write(context) {
    const { db, workspaceId, target, data, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const id = demoMailboxId();
    add(context, [
      workspace.delete(mailboxCredentials, eq(mailboxCredentials.mailboxId, id)),
      workspace.delete(mailboxes, eq(mailboxes.id, id)),
      workspace.delete(
        resourceScopes,
        and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.resourceId, id)),
      ),
      workspace.insert(mailboxes, {
        id,
        address: data.sender.email.toLowerCase(),
        displayName: data.sender.name,
        provider: "smtp",
        providerAppId: null,
        providerAppScope: null,
        connectedBy: target.ownerId,
        connectedAt: now,
      }),
      workspace.insert(mailboxCredentials, {
        mailboxId: id,
        kind: "password",
        providerAppId: null,
        scopes: null,
        username: data.sender.email.toLowerCase(),
        smtpHost: DEMO_MAIL_SERVERS.smtp.host,
        smtpPort: DEMO_MAIL_SERVERS.smtp.port,
        imapHost: DEMO_MAIL_SERVERS.imap.host,
        imapPort: DEMO_MAIL_SERVERS.imap.port,
      }),
      workspace.insert(resourceScopes, {
        resourceType: "mailbox",
        resourceId: id,
        ownerId: target.ownerId,
        scope: "shared",
        state: "active",
      }),
    ]);
    // The mailbox, its credential and its ownership row.
    return 3;
  },
};
const MS_PER_HOUR = 60 * 60 * 1000;
/** The demo's sending domain id: the same on every run. */
export function demoDomainId(): Id<"dom"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(2) })("dom");
}
/**
 * The sending domain of the demo's mailbox (T-028), as its last check left
 * it: MX, SPF and DKIM pass, DMARC is missing, so its sends are paused and
 * the screen shows the record to add. Its next recheck is a day after the
 * seed. Rewritten on every seed; no DNS is asked.
 */
export const sendingDomainWriter: DemoWriter = {
  name: "sending_domains",
  write(context) {
    const { db, workspaceId, target, data, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const id = demoDomainId();
    const domain = data.sender.email.slice(data.sender.email.lastIndexOf("@") + 1).toLowerCase();
    const pass = (found: string[], selector: string | null = null) => ({
      status: "pass" as const,
      problem: null,
      found,
      selector,
    });
    add(context, [
      workspace.delete(sendingDomains, eq(sendingDomains.id, id)),
      db.forInstance().delete(sendingDomainRechecks, eq(sendingDomainRechecks.domainId, id)),
      workspace.insert(sendingDomains, {
        id,
        domain,
        dkimSelector: null,
        status: "failing",
        checks: {
          mx: pass([`10 ${DEMO_MAIL_SERVERS.smtp.host}.`]),
          spf: pass([`v=spf1 include:${DEMO_MAIL_SERVERS.smtp.host} ~all`]),
          dkim: pass([], "default"),
          dmarc: { status: "missing", problem: null, found: [], selector: null },
        },
        checkedAt: now,
        failingSince: now,
        addedBy: target.ownerId,
      }),
      db.forInstance().insert(sendingDomainRechecks, {
        domainId: id,
        domainWorkspaceId: workspaceId,
        dueAt: now + DOMAIN_RECHECK_HOURS * MS_PER_HOUR,
      }),
    ]);
    // The domain and its place in the recheck schedule.
    return 2;
  },
};
export const DEMO_WRITERS: readonly DemoWriter[] = [
  workspaceWriter,
  ownershipWriter,
  offersWriter,
  personasWriter,
  companiesWriter,
  contactEmailsWriter,
  researchWriter,
  fitWriter,
  anglesWriter,
  mailboxWriter,
  sendingDomainWriter,
  threadsWriter,
  modelsWriter,
  triageWriter,
  inboxWriter,
  draftsWriter,
  teamMailboxesWriter,
  sequencesWriter,
  reviewWriter,
  campaignsWriter,
  resultsWriter,
  accountsWriter,
];
/** Parts of the example that no table holds yet; each feature's writer removes its entry. */
export const DEMO_NOT_STORED_YET: readonly (keyof DemoData)[] = [];
