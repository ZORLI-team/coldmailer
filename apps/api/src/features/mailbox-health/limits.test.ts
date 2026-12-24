// CR-183: a mailbox's own bounce limits, over the workspace's sending setting.
import { BOUNCE_PAUSE_MIN, BOUNCE_PAUSE_MIN_HIGHEST, BOUNCE_PAUSE_RATE } from "@ce/core/constants";
import { settings } from "@ce/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { callerOf } from "../../http/routes/events/caller.ts";
import {
  call,
  checked,
  db,
  member,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  useMailboxesApi,
  type As,
} from "../mailboxes/fixtures/mailboxes-api.ts";
import { setHealthViewerResolver, type HealthViewerResolver } from "./index.ts";

useMailboxesApi();

let previousViewer: HealthViewerResolver | undefined;
beforeAll(() => {
  previousViewer = setHealthViewerResolver(async (c) => {
    const { workspaceId, userId } = await callerOf(c);
    return { workspaceId, userId: userId ?? "", isAdmin: true, adminsReadPrivateContent: false };
  });
});
afterAll(() => {
  if (previousViewer !== undefined) setHealthViewerResolver(previousViewer);
});

interface Health {
  id: string;
  sending: {
    pauseRate: number;
    pauseMin: number;
    ownLimits: { pauseRate: number | null; pauseMin: number | null };
  };
}

async function healthOf(as: As): Promise<Health[]> {
  const response = await call("/v1/mailboxes/health", as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: Health[] }>()).items;
}

async function smtpMailbox(as: As): Promise<string> {
  const created = await send("POST", "/v1/mailboxes/smtp", as, smtpBody({ visibility: "shared" }));
  return (await created.json<{ mailbox: { id: string } }>()).mailbox.id;
}

describe("a mailbox's own bounce limits", () => {
  const limits = (as: As, id: string, body: object) =>
    send("PUT", `/v1/mailboxes/${id}/bounce-limits`, as, body);
  const saved = async (response: Response) => {
    expect(response.status).toBe(200);
    return (await response.json<{ mailbox: Health }>()).mailbox.sending;
  };

  it("CR-183 replace the workspace's for that mailbox only, field by field, and are audited", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await smtpMailbox(as);
    const other = await smtpMailbox(as);
    expect(await saved(await limits(as, id, { pauseRate: 0.01, pauseMin: null }))).toMatchObject({
      pauseRate: 0.01,
      pauseMin: BOUNCE_PAUSE_MIN,
      ownLimits: { pauseRate: 0.01, pauseMin: null },
    });
    expect(checked).toContain("settings.update");
    expect(await saved(await limits(as, id, { pauseRate: null, pauseMin: 5 }))).toMatchObject({
      pauseRate: BOUNCE_PAUSE_RATE,
      pauseMin: 5,
    });
    const untouched = (await healthOf(as)).find((mailbox) => mailbox.id === other);
    expect(untouched?.sending).toMatchObject({
      pauseMin: BOUNCE_PAUSE_MIN,
      ownLimits: { pauseRate: null, pauseMin: null },
    });
    expect(await saved(await limits(as, id, { pauseRate: null, pauseMin: null }))).toMatchObject({
      pauseMin: BOUNCE_PAUSE_MIN,
      ownLimits: { pauseRate: null, pauseMin: null },
    });
    const audit = (await rowsOf(workspaceId)).audit.filter(
      (entry) => entry.action === "mailbox.bounce_limits_changed",
    );
    expect(audit.map((entry) => entry.after)).toEqual([
      { pauseRate: 0.01, pauseMin: null },
      { pauseRate: null, pauseMin: 5 },
      { pauseRate: null, pauseMin: null },
    ]);
  });

  it("CR-183 follow the workspace's sending setting, also one saved before it had a minimum", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await smtpMailbox(as);
    const read = await call("/v1/settings/sending", as);
    const { setting } = await read.json<{ setting: { value: Record<string, unknown> } }>();
    const old = { ...setting.value, bouncePauseRate: 0.02 };
    delete (old as Record<string, unknown>).bouncePauseMin;
    const database = db();
    await database.batch([
      database.forWorkspace(workspaceId).insert(settings, {
        section: "sending",
        version: 1,
        value: old,
        updatedBy: "user_test",
      }),
    ]);
    const [mailbox] = await healthOf(as);
    expect(mailbox?.sending).toMatchObject({ pauseRate: 0.02, pauseMin: BOUNCE_PAUSE_MIN });
  });

  it("CR-183 stay within the instance's rate, and only settings.update may change them", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await smtpMailbox(as);
    const over = await limits(as, id, { pauseRate: BOUNCE_PAUSE_RATE * 2, pauseMin: null });
    expect(over.status).toBe(422);
    expect((await errorOf(over)).code).toBe("setting.over_limit");
    for (const pauseMin of [0, BOUNCE_PAUSE_MIN_HIGHEST + 1, 1.5])
      expect((await limits(as, id, { pauseRate: null, pauseMin })).status).toBe(400);
    const own = { pauseRate: null, pauseMin: 1 };
    expect((await limits({ ...as, deny: "settings.update" }, id, own)).status).toBe(403);
    const stranger = member((await provisionedWorkspace()).workspaceId);
    expect((await limits(stranger, id, own)).status).toBe(404);
  });
});
