// T-040: the Mailboxes screen's API. Each mailbox's health and sending today
// (AC-F021-2's cap on the ramp, AC-F021-3's bounce rate), what an admin may
// know of a member's private mailbox (AC-F013-1), and resuming a mailbox the
// bounce rate paused (AC-F021-3, CR-045).
import { newId, type Id } from "@ce/core/ids";
import { and, eq, mailboxSyncs, resourceScopes, sendingDomains } from "@ce/db";
import { BOUNCE_PAUSE_RATE, DAILY_CAP_WARMED, RAMP_START_PER_DAY } from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { callerOf } from "../../http/routes/events/caller.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import {
  call,
  checked,
  clock,
  connectOAuth,
  db,
  member,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  useMailboxesApi,
  type As,
} from "../mailboxes/fixtures/mailboxes-api.ts";
import { setHealthViewerResolver, type HealthViewerResolver } from "./index.ts";

useMailboxesApi();

// Who is looking, from the harness's caller; everyone is an admin unless the
// test denies `ownership.manage` (as the real viewer asks BuildBase).
let previousViewer: HealthViewerResolver | undefined;
beforeAll(() => {
  previousViewer = setHealthViewerResolver(async (c) => {
    const { workspaceId, userId } = await callerOf(c);
    const isAdmin = c.req.header("X-Test-Deny") !== "ownership.manage";
    return { workspaceId, userId: userId ?? "", isAdmin, adminsReadPrivateContent: false };
  });
});
afterAll(() => {
  if (previousViewer !== undefined) setHealthViewerResolver(previousViewer);
});

interface Health {
  id: string;
  address: string;
  mine: boolean;
  access: string;
  status: string;
  visibility: string;
  sending: {
    paused: boolean;
    slotsToday: number;
    dailyCap: number;
    warmedCap: number;
    warming: boolean;
    bounces: { sent: number; bounced: number; rate: number };
    pauseRate: number;
    domain: string;
  };
  reading: { lastReadAt: number | null; failingSince: number | null; errorCode: string | null };
}

async function healthOf(as: As): Promise<Health[]> {
  const response = await call("/v1/mailboxes/health", as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: Health[] }>()).items;
}

async function smtpMailbox(as: As, visibility = "shared"): Promise<Id<"mbx">> {
  const created = await send("POST", "/v1/mailboxes/smtp", as, smtpBody({ visibility }));
  return (await created.json<{ mailbox: { id: Id<"mbx"> } }>()).mailbox.id;
}

/** Sends once from the mailbox and has that send bounce, with one bounce enough to pause it. */
async function pauseByBounce(workspaceId: Id<"ws">, mailboxId: Id<"mbx">): Promise<void> {
  const stub = coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId);
  const key = `test:${crypto.randomUUID()}`;
  const slot = await stub.reserveSlot({ mailboxId, workspaceId, key });
  expect(slot.ok).toBe(true);
  clock.advance(MS_PER_MINUTE);
  const status = await stub.recordBounce({
    mailboxId,
    workspaceId,
    key,
    policy: { bouncePauseMin: 1 },
    correlationId: newId("cor"),
  });
  expect(status.paused).toBe(true);
}

describe("the mailboxes' health", () => {
  it("AC-F021-2 shows today's sends against today's cap on the ramp, and the warmed cap", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await smtpMailbox(as);
    const stub = coordinatorFor(env.MAILBOX_COORDINATOR, id);
    expect((await stub.reserveSlot({ mailboxId: id, workspaceId, key: "test:a" })).ok).toBe(true);

    const [mailbox] = await healthOf(as);
    expect(checked).toContain("resources.read");
    expect(mailbox).toMatchObject({
      id,
      mine: true,
      access: "full",
      status: "connected",
      visibility: "shared",
      sending: {
        paused: false,
        slotsToday: 1,
        dailyCap: RAMP_START_PER_DAY,
        warmedCap: DAILY_CAP_WARMED,
        warming: true,
        bounces: { sent: 1, bounced: 0, rate: 0 },
        pauseRate: BOUNCE_PAUSE_RATE,
      },
    });
  });

  it("CR-139 shows whether the mailbox's sending domain lets it send", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await smtpMailbox(as);
    const [before] = await healthOf(as);
    expect(before?.sending.domain).toBe("not_added");
    const database = db();
    const domain = (before?.address ?? "").split("@")[1] ?? "";
    await database.batch([
      database.forWorkspace(workspaceId).insert(sendingDomains, {
        id: newId("dom"),
        domain,
        dkimSelector: null,
        status: "failing",
        checks: null,
        checkedAt: null,
        failingSince: clock.now(),
        addedBy: "usr_owner",
      }),
    ]);
    const [after] = await healthOf(as);
    expect(after).toMatchObject({ status: "connected", sending: { domain: "failing" } });
  });

  it("CR-139 shows when the mailbox was last read, and since when its reads keep failing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await smtpMailbox(as);
    const [unread] = await healthOf(as);
    expect(unread?.reading).toEqual({ lastReadAt: null, failingSince: null, errorCode: null });
    const readAt = clock.now();
    const database = db();
    await database.batch([
      database.forWorkspace(workspaceId).insert(mailboxSyncs, {
        mailboxId: id,
        cursor: "imap1.1.1.-.-",
        lastReadAt: readAt,
        lastResyncAt: null,
        watchExpiresAt: null,
        watchRenewAt: null,
        failingSince: readAt + MS_PER_MINUTE,
        lastErrorCode: "mail.unavailable",
      }),
    ]);
    const [failing] = await healthOf(as);
    expect(failing?.reading).toEqual({
      lastReadAt: readAt,
      failingSince: readAt + MS_PER_MINUTE,
      errorCode: "mail.unavailable",
    });
  });

  it("AC-F021-3 shows a mailbox the bounce rate paused, with its bounces", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await smtpMailbox(as);
    await pauseByBounce(workspaceId, id);
    const [mailbox] = await healthOf(as);
    expect(mailbox?.sending).toMatchObject({
      paused: true,
      bounces: { sent: 1, bounced: 1, rate: 1 },
    });
  });

  it("AC-F013-1 an admin knows of a member's private mailbox as metadata; another member does not", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const id = await smtpMailbox(owner, "personal");
    const admin = member(workspaceId);
    const colleague = { ...member(workspaceId), deny: "ownership.manage" as const };
    expect(await healthOf(colleague)).toEqual([]);
    expect(await healthOf(admin)).toMatchObject([{ id, mine: false, access: "metadata" }]);
  });

  it("AC-F018-4 a mailbox waiting for its owner to reconnect shows Reconnect needed; a removed one is gone", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const waiting = await smtpMailbox(as);
    const removed = await connectOAuth(as, (await providerApp(workspaceId)).id);
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(
          resourceScopes,
          { state: "awaiting_reconnection" },
          and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.resourceId, waiting)),
        ),
    ]);
    expect((await send("DELETE", `/v1/mailboxes/${removed}`, as)).status).toBe(200);
    expect(await healthOf(as)).toMatchObject([{ id: waiting, status: "reconnect_needed" }]);
  });
});

describe("pausing a mailbox", () => {
  it("CR-168 its owner or an admin pauses it, another member may not, and resuming lifts it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const id = await smtpMailbox(owner);
    const colleague = { ...member(workspaceId), deny: "ownership.manage" as const };
    const refused = await send("POST", `/v1/mailboxes/${id}/pause`, colleague);
    expect(refused.status).toBe(403);
    expect((await errorOf(refused)).code).toBe("mailbox.pause_not_allowed");
    const other = member((await provisionedWorkspace()).workspaceId);
    expect((await send("POST", `/v1/mailboxes/${id}/pause`, other)).status).toBe(404);

    for (const as of [owner, member(workspaceId)]) {
      const response = await send("POST", `/v1/mailboxes/${id}/pause`, as);
      expect(response.status).toBe(200);
      const { mailbox } = await response.json<{ mailbox: Health }>();
      expect(mailbox.sending).toMatchObject({ paused: true, pauseReason: "manual" });
    }
    const paused = (await rowsOf(workspaceId)).events.filter(
      (event) => event.type === "mailbox.paused",
    );
    expect(paused).toMatchObject([{ payload: { mailboxId: id, reason: "manual" } }]);
    const resumed = await send("POST", `/v1/mailboxes/${id}/resume`, owner);
    expect((await resumed.json<{ mailbox: Health }>()).mailbox.sending).toMatchObject({
      paused: false,
      pauseReason: null,
    });
  });
});

describe("resuming a mailbox", () => {
  it("AC-F021-3 its owner resumes a bounce-paused mailbox; the window starts over", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await smtpMailbox(as);
    await pauseByBounce(workspaceId, id);

    const response = await send("POST", `/v1/mailboxes/${id}/resume`, as);
    expect(response.status).toBe(200);
    expect(checked).toContain("mailboxes.connect");
    const { mailbox } = await response.json<{ mailbox: Health }>();
    expect(mailbox.sending).toMatchObject({ paused: false, bounces: { sent: 0, bounced: 0 } });
    const resumed = (await rowsOf(workspaceId)).events.filter(
      (event) => event.type === "mailbox.resumed",
    );
    expect(resumed).toMatchObject([{ payload: { mailboxId: id, reason: "manual" } }]);
    // Again: nothing to resume, nothing emitted.
    expect((await send("POST", `/v1/mailboxes/${id}/resume`, as)).status).toBe(200);
    expect(
      (await rowsOf(workspaceId)).events.filter((event) => event.type === "mailbox.resumed"),
    ).toHaveLength(1);
  });

  it("CL-SEC-01 another member may not resume a shared mailbox; an admin may", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const id = await smtpMailbox(owner);
    await pauseByBounce(workspaceId, id);
    const colleague = { ...member(workspaceId), deny: "ownership.manage" as const };
    const refused = await send("POST", `/v1/mailboxes/${id}/resume`, colleague);
    expect(refused.status).toBe(403);
    expect((await errorOf(refused)).code).toBe("mailbox.resume_not_allowed");
    const denied = await send("POST", `/v1/mailboxes/${id}/resume`, {
      ...owner,
      deny: "mailboxes.connect",
    });
    expect(denied.status).toBe(403);
    const admin = member(workspaceId);
    const resumed = await send("POST", `/v1/mailboxes/${id}/resume`, admin);
    expect((await resumed.json<{ mailbox: Health }>()).mailbox.sending.paused).toBe(false);
  });

  it("CL-SEC-05 a mailbox of another workspace is not found", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const id = await smtpMailbox(member(workspaceId));
    const other = member((await provisionedWorkspace()).workspaceId);
    const response = await send("POST", `/v1/mailboxes/${id}/resume`, other);
    expect(response.status).toBe(404);
  });
});
