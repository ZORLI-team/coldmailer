/**
 * Each mailbox's health for the Mailboxes screen (F-021, F-018; T-040): its
 * connection status (the coordinator's health, or waiting for its owner),
 * and its sending: today's slots against today's cap on the ramp, whether
 * it is still warming up, the bounce rate over BOUNCE_PAUSE_WINDOW_DAYS and
 * whether that rate paused it (CR-045), and its sending domain's state,
 * since a domain that is not added or not passing pauses its sends too
 * (CR-139), and its reading: when the inbound sync last read it, and since
 * when and with what code its runs keep failing (CR-139). Members see their own mailboxes and
 * the shared ones; Owners and Admins also see that members' private
 * mailboxes exist, with their health and counts (`metadata`, AC-F013-1).
 */
import { MAILBOXES_MAX, SENDING_DOMAINS_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  eq,
  mailboxSyncs,
  resourceScopes,
  sendingDomains,
  type Row,
  type SendingDomainStatus,
} from "@ce/db";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { MailboxCoordinator, PacingStatus } from "../../objects/mailbox-coordinator/index.ts";
import {
  dailyCapOn,
  resolvePolicy,
  type PauseReason,
} from "../../objects/mailbox-coordinator/pacing/index.ts";
import { accessTo, type Access, type Viewer } from "../../platform/ownership/index.ts";
import { MAILBOX_RESOURCE, type MailboxProvider, type Visibility } from "../mailboxes/model.ts";
import { listConnected, type MailboxRow } from "../mailboxes/store.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Logger } from "@ce/core/logger";
import {
  bounceLimitsOf,
  everyBounceLimits,
  withBounceLimits,
  type BounceLimits,
} from "../send/bounce-limits.ts";
import { sendingPolicy, type SendingPolicy } from "../send/settings.ts";
import { domainOfAddress } from "../domains/model.ts";

export const HEALTH_STATUSES = Object.freeze([
  "connected",
  "degraded",
  "reconnect_needed",
  "awaiting_transfer",
  "stopped",
] as const);
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

/** The mailbox's sending domain: its check status, or `not_added`; only `passing` lets it send. */
export type MailboxDomainState = SendingDomainStatus | "not_added";

export interface MailboxSending {
  /** Its sends are paused until a person resumes them, and why (CR-169). */
  readonly paused: boolean;
  readonly pauseReason: PauseReason | null;
  readonly pausedAt: number | null;
  /** Slots taken today (UTC) and today's cap on the ramp. */
  readonly slotsToday: number;
  readonly dailyCap: number;
  /** The cap once warmed, and how much the cap grows each day until then. */
  readonly warmedCap: number;
  readonly rampStepPerDay: number;
  readonly warming: boolean;
  readonly bounces: { readonly sent: number; readonly bounced: number; readonly rate: number };
  /** Of the same sends: refused by a spam filter or sender rule, and reported as spam. */
  readonly refused: number;
  readonly complaints: number;
  /** At least `pauseMin` bounces and a bounce rate above `pauseRate` pause the mailbox. */
  readonly pauseRate: number;
  readonly pauseMin: number;
  /** The mailbox's own of the two; null where it follows the workspace (CR-183). */
  readonly ownLimits: BounceLimits;
  readonly domain: MailboxDomainState;
}

/** How the inbound sync reads the mailbox; all null before its first read. */
export interface MailboxReading {
  readonly lastReadAt: number | null;
  /** Since when every read has failed, and the last failure's code; null while reads succeed. */
  readonly failingSince: number | null;
  readonly errorCode: string | null;
}

export interface MailboxHealthView {
  readonly id: Id<"mbx">;
  readonly address: string;
  readonly displayName: string | null;
  readonly provider: MailboxProvider;
  readonly visibility: Visibility;
  readonly mine: boolean;
  /** `full` for your own and shared mailboxes; `metadata` for a member's private one. */
  readonly access: Exclude<Access, "audited">;
  readonly status: HealthStatus;
  readonly sending: MailboxSending;
  readonly reading: MailboxReading;
}

/** What one listing reads once for every mailbox. */
interface Known {
  readonly domains: ReadonlyMap<string, SendingDomainStatus>;
  readonly syncs: ReadonlyMap<string, Row<typeof mailboxSyncs>>;
  readonly limits: ReadonlyMap<string, BounceLimits>;
}

function readingOf(sync: Row<typeof mailboxSyncs> | undefined): MailboxReading {
  return {
    lastReadAt: sync?.lastReadAt ?? null,
    failingSince: sync?.failingSince ?? null,
    errorCode: sync?.lastErrorCode ?? null,
  };
}

export interface HealthContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly coordinators: DurableObjectNamespace<MailboxCoordinator>;
}

type Owner = Parameters<typeof accessTo>[0];

function statusOf(owner: Owner, health: string | null): HealthStatus {
  if (owner.state === "awaiting_transfer") return "awaiting_transfer";
  if (owner.state === "awaiting_reconnection") return "reconnect_needed";
  if (health === "degraded" || health === "reconnect_needed" || health === "stopped") return health;
  return "connected";
}

function sendingOf(
  pacing: PacingStatus | null,
  policy: ReturnType<typeof resolvePolicy>,
  ownLimits: BounceLimits,
  domain: MailboxDomainState,
): MailboxSending {
  const dailyCap = pacing?.dailyCap ?? dailyCapOn(0, policy);
  return {
    paused: pacing?.paused ?? false,
    pauseReason: pacing?.pausedFor ?? null,
    pausedAt: pacing?.pausedAt ?? null,
    slotsToday: pacing?.slotsToday ?? 0,
    dailyCap,
    warmedCap: policy.dailyCap,
    rampStepPerDay: policy.rampStepPerDay,
    warming: dailyCap < policy.dailyCap,
    bounces: pacing?.bounces ?? { sent: 0, bounced: 0, rate: 0 },
    refused: pacing?.refused ?? 0,
    complaints: pacing?.complaints ?? 0,
    pauseRate: policy.bouncePauseRate,
    pauseMin: policy.bouncePauseMin,
    ownLimits,
    domain,
  };
}

async function viewOf(
  context: HealthContext,
  row: MailboxRow,
  owner: Owner,
  access: Exclude<Access, "audited">,
  viewer: Viewer,
  workspacePolicy: SendingPolicy,
  known: Known,
): Promise<MailboxHealthView> {
  const id = row.id as Id<"mbx">;
  const stub = coordinatorFor(context.coordinators, id);
  const ownLimits = known.limits.get(id) ?? bounceLimitsOf(undefined);
  const policy = withBounceLimits(workspacePolicy, ownLimits);
  const [status, pacing] = await Promise.all([
    // Health is kept on the row since CR-123 (PERF-6); pacing still comes live.
    row.provider === "smtp" || row.health !== null
      ? Promise.resolve(row.health === null ? null : { health: row.health })
      : stub.status(),
    stub.pacing(policy),
  ]);
  return {
    id,
    address: row.address,
    displayName: row.displayName,
    provider: row.provider,
    visibility: owner.scope === "shared" ? "shared" : "personal",
    mine: owner.ownerId === viewer.userId,
    access,
    status: statusOf(owner, status?.health ?? null),
    sending: sendingOf(
      pacing,
      resolvePolicy(policy),
      ownLimits,
      known.domains.get(domainOfAddress(row.address)) ?? "not_added",
    ),
    reading: readingOf(known.syncs.get(id)),
  };
}

/** The health of every mailbox `viewer` may know of, by address. */
export async function listHealth(
  context: HealthContext,
  viewer: Viewer,
): Promise<MailboxHealthView[]> {
  const { db } = context.runtime;
  const workspace = db.forWorkspace(viewer.workspaceId);
  const [rows, owners, policy, domainRows, syncRows, limits] = await Promise.all([
    listConnected(db, viewer.workspaceId),
    workspace.select(resourceScopes, {
      where: eq(resourceScopes.resourceType, MAILBOX_RESOURCE),
      limit: MAILBOXES_MAX,
    }),
    sendingPolicy(context.runtime, context.logger, viewer.workspaceId),
    workspace.select(sendingDomains, { limit: SENDING_DOMAINS_MAX }),
    workspace.select(mailboxSyncs, { limit: MAILBOXES_MAX }),
    everyBounceLimits(db, viewer.workspaceId),
  ]);
  const known: Known = {
    domains: new Map(domainRows.map((row) => [row.domain, row.status])),
    syncs: new Map(syncRows.map((row) => [row.mailboxId, row])),
    limits,
  };
  const ownerOf = new Map(owners.map((owner) => [owner.resourceId, owner]));
  const visible = rows.flatMap((row) => {
    const owner = ownerOf.get(row.id);
    const access = owner === undefined ? null : accessTo(owner, viewer);
    if (owner === undefined || access === null) return [];
    return [{ row, owner, access: access === "full" ? ("full" as const) : ("metadata" as const) }];
  });
  return Promise.all(
    visible.map(({ row, owner, access }) =>
      viewOf(context, row, owner, access, viewer, policy, known),
    ),
  );
}
