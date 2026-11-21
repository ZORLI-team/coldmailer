/**
 * Link and open tracking's Workers test harness, on the send interface's
 * (local D1 and R2, the fake mail servers, a fake clock, a random
 * MASTER_KEY, provisioned workspaces): an active tracking domain stored as
 * F-045 stores one, the workspace's `tracking` setting, enrolments and
 * campaigns written as the sequence engine and campaigns write them, and
 * requests to the Worker on a tracking host. Fake hosts and values only.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  asc,
  campaigns,
  enrollments,
  eq,
  outboxEvents,
  settings,
  trackedLinks,
  trackingDomains,
  trackingEvents,
  trackingHostnames,
} from "@ce/db";
import { env } from "cloudflare:workers";
import PostalMime from "postal-mime";
import { beforeAll, afterAll } from "vitest";
import type { WorkerEnv } from "../../../config/env.ts";
import worker from "../../../index.ts";
import { send, type OutboundMessage, type SendContext } from "../../send/index.ts";
import {
  clock,
  coldEmail,
  db,
  masterKey,
  provisionedWorkspace,
  servers,
  smtpMailbox,
  useSend,
  type TestMailbox,
} from "../../send/fixtures/send.ts";
import { trackingDomainsSection, type TrackingHost } from "../../tracking-domains/index.ts";
import { setTrackingHostClock } from "../host.ts";
import { TRACKING_SETTINGS_SECTION, type TrackingSettings } from "../settings.ts";

export * from "../../send/fixtures/send.ts";

/** The Worker's bindings with the harness's MASTER_KEY. */
export const bindings = { ...env, MASTER_KEY: masterKey } as WorkerEnv;

export function useTracking(): void {
  useSend();
  let previous: (() => number) | null = null;
  beforeAll(() => {
    previous = setTrackingHostClock(() => clock.now());
  });
  afterAll(() => {
    if (previous !== null) setTrackingHostClock(previous);
  });
}

/** An active tracking domain of the workspace, as F-045 stores one once Cloudflare reports it live. */
export async function activeTrackingDomain(workspaceId: Id<"ws">): Promise<TrackingHost> {
  const hostname = `track.brand-${crypto.randomUUID().slice(0, 8)}.example`;
  const domainId = newId("dom");
  const websiteUrl = `https://${hostname.slice("track.".length)}`;
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).insert(trackingDomains, {
      id: domainId,
      hostname,
      websiteUrl,
      status: "active",
      customHostnameId: `ch-${crypto.randomUUID()}`,
      hostnameStatus: "active",
      certificateStatus: "active",
      problem: null,
      checkedAt: clock.now(),
      activeSince: clock.now(),
      pausedSince: null,
      addedBy: "usr_owner",
    }),
    database.forInstance().insert(trackingHostnames, {
      hostname,
      domainId,
      domainWorkspaceId: workspaceId,
      websiteUrl,
      dueAt: clock.now(),
    }),
  ]);
  return { hostname, domainId, workspaceId, websiteUrl };
}

/** Writes the workspace's `tracking` setting (its override of the defaults). */
export async function setTracking(
  workspaceId: Id<"ws">,
  value: Partial<TrackingSettings>,
): Promise<void> {
  const full: TrackingSettings = {
    enabled: true,
    opens: false,
    clicks: false,
    untrackedLinks: [],
    retentionDays: 365,
    ...value,
  };
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.delete(settings, eq(settings.section, TRACKING_SETTINGS_SECTION)),
    workspace.insert(settings, { section: TRACKING_SETTINGS_SECTION, value: full, version: 1 }),
  ]);
}

/** An enrolment in a sequence (and, with `campaign`, that sequence's campaign), as stored. */
export async function enrolment(
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  options: { address: string; timeZone?: string; companyDomain?: string; campaign?: boolean },
) {
  const enrollmentId = newId("enr");
  const sequenceId = newId("seq");
  const campaignId = newId("cmp");
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.insert(enrollments, {
      id: enrollmentId,
      sequenceId,
      sequenceVersion: 1,
      mailboxId,
      address: options.address,
      addressHash: "hash",
      name: null,
      companyDomain: options.companyDomain ?? "northwind.example",
      contactId: null,
      companyId: null,
      timeZone: options.timeZone ?? "America/New_York",
      values: { data: {}, ai: {} },
      status: "active",
      stepsSent: 0,
      rfcMessageIds: [],
      repliesSeenAt: clock.now(),
      sendAttempts: 0,
      enrolledBy: "usr_owner",
    }),
    ...(options.campaign === true
      ? [
          workspace.insert(campaigns, {
            id: campaignId,
            name: "Northwind",
            personaId: newId("prs"),
            personaVersion: 1,
            sequenceId,
            subjects: [],
            status: "active",
            createdBy: "usr_owner",
            updatedBy: "usr_owner",
          }),
        ]
      : []),
  ]);
  return { enrollmentId, sequenceId, campaignId };
}

/** The message's stored links, by position. */
export async function linksOf(workspaceId: Id<"ws">, messageId: string) {
  return await db()
    .forWorkspace(workspaceId)
    .select(trackedLinks, {
      where: eq(trackedLinks.messageId, messageId),
      orderBy: [asc(trackedLinks.position)],
    });
}

/** The workspace's tracking rows and events, oldest first. */
export async function trackingRowsOf(workspaceId: Id<"ws">) {
  const workspace = db().forWorkspace(workspaceId);
  const rows = await workspace.select(trackingEvents, {
    orderBy: [asc(trackingEvents.occurredAt), asc(trackingEvents.id)],
  });
  const events = (
    await workspace.select(outboxEvents, {
      orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)],
    })
  ).filter((row) => row.type.startsWith("tracking."));
  return { rows, events };
}

/** The tracking token in a `https://<host><path><token>` URL of `text`. */
export function tokensIn(text: string, host: string, path: string): string[] {
  const escaped = `https://${host}${path}`.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return [...text.matchAll(new RegExp(`${escaped}([A-Za-z0-9_.-]+)`, "g"))].map(
    // A full stop after the URL ends the sentence, not the token.
    (match) => (match[1] ?? "").replace(/\.+$/, ""),
  );
}

export const FOLLOW_UP =
  "Hi Priya,\n\nHere is the case study: https://brightside.example/case-study.\n\n" +
  "Book a time at https://cal.example/sam/30min if useful.";

/** The instance's Cloudflare for SaaS zone, so the host router serves tracking hosts. */
export async function connectZone(): Promise<void> {
  const database = db();
  await database.batch([
    database.forInstance().delete(settings, eq(settings.section, trackingDomainsSection.key)),
    database.forInstance().insert(settings, {
      section: trackingDomainsSection.key,
      version: 1,
      value: {
        ...trackingDomainsSection.defaults,
        zoneId: "zone-saas-1",
        zoneName: "coldmailer.example",
        cnameTarget: "track.coldmailer.example",
      },
    }),
  ]);
}

export function fetchOn(url: string, init: RequestInit = {}) {
  return worker.fetch(new Request(url, { redirect: "manual", ...init }), bindings);
}

export async function deliveredText(mailbox: TestMailbox): Promise<string> {
  const raw = servers.submissions(mailbox.address).at(-1)?.raw ?? "";
  return (await PostalMime.parse(raw)).text ?? "";
}

/** A workspace with a mailbox, an active tracking domain and tracking set as `value` says. */
export async function trackedWorkspace(value: Parameters<typeof setTracking>[1]) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const host = await activeTrackingDomain(workspaceId);
  await setTracking(workspaceId, value);
  await connectZone();
  return { workspaceId, mailbox, host };
}

export function followUp(mailbox: TestMailbox, key = `enr_test:${crypto.randomUUID()}:2`) {
  return coldEmail(mailbox, {
    firstEmail: false,
    idempotencyKey: key,
    template: { kind: "inline", subject: "Re: payments", body: FOLLOW_UP },
  });
}

/** Sends `message`, waiting out the mailbox's pacing on the fake clock. */
export async function sentId(context: SendContext, message: OutboundMessage) {
  let outcome = await send(context, message);
  if (outcome.outcome === "deferred") {
    clock.set(outcome.retryAt);
    outcome = await send(context, message);
  }
  if (outcome.outcome !== "sent") throw new Error(`expected sent, got ${outcome.outcome}`);
  return outcome.messageId;
}
