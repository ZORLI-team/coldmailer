// T-016: the ownership table on local D1: recording owners, the visible
// resources of a kind (AC-F013-1), sharing in place (AC-F013-2) and private
// mailbox content reads (AC-F013-4).
import { RESOURCES_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { auditOf, claim, database, rowsOf, userId, viewer } from "./fixtures/ownership.ts";
import { authorizeContentRead } from "./private-mailboxes.ts";
import { changeScope } from "./sharing.ts";
import {
  awaitingTransferQuery,
  claimResource,
  visibleQueries,
  RESOURCES,
  visibleResources,
} from "./store.ts";
import { createUsageChecks } from "./usage.ts";
import type { Database } from "@ce/db";
import type { Viewer } from "./visibility.ts";
import { listRead } from "../../http/lists/index.ts";

beforeAll(() => migrate(env.DB));

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    return error instanceof AppError ? error.code : String(error);
  }
};

/** The page after the id `after`, or the first. */
const from = (after: string | null) =>
  listRead(RESOURCES, { limit: RESOURCES_PAGE_SIZE, after: after ?? undefined });
const see = (db: Database, who: Viewer, type: string, after: string | null = null) =>
  visibleResources(db, who, { type, read: from(after) });

describe("recording owners", () => {
  it("refuses a scope the kind cannot take, and instance scope inside a workspace", () => {
    const db = database();
    const ws = newId("ws");
    const ref = { resourceType: "persona", resourceId: newId("prs"), ownerId: userId() };
    expect(() => claimResource(db, ws, { ...ref, scope: "instance" })).toThrow(
      expect.objectContaining({ code: "ownership.scope_not_allowed" }),
    );
    expect(() =>
      claimResource(db, ws, {
        resourceType: "provider_app",
        resourceId: newId("app"),
        ownerId: userId(),
        scope: "instance",
      }),
    ).toThrow(expect.objectContaining({ code: "ownership.scope_not_allowed" }));
    expect(() => claimResource(db, ws, { ...ref, resourceType: "thing", scope: "shared" })).toThrow(
      expect.objectContaining({ code: "ownership.unknown_resource_type" }),
    );
  });
});

describe("visible resources", () => {
  it("AC-F013-1 lists the workspace's and the instance's resources a member may see", async () => {
    const ws = newId("ws");
    const [me, colleague, admin] = [userId(), userId(), userId()];
    const mine = await claim(ws, "mailbox", me, "personal");
    const theirs = await claim(ws, "mailbox", colleague, "personal");
    const team = await claim(ws, "mailbox", colleague, "shared");
    await claim(newId("ws"), "mailbox", me, "shared"); // another workspace
    const instanceApp = await claim(null, "provider_app", null, "instance");
    const workspaceApp = await claim(ws, "provider_app", admin, "shared");

    const ids = async (type: string, who = viewer(ws, me)) =>
      (await see(database(), who, type)).items.map((each) => [each.resourceId, each.access]);
    expect(await ids("mailbox")).toEqual(
      [
        [mine.resourceId, "full"],
        [team.resourceId, "full"],
      ].sort(),
    );
    expect(await ids("mailbox", viewer(ws, admin, true))).toEqual(
      [
        [mine.resourceId, "metadata"],
        [theirs.resourceId, "metadata"],
        [team.resourceId, "full"],
      ].sort(),
    );
    const apps = await ids("provider_app");
    expect(apps).toContainEqual([workspaceApp.resourceId, "full"]);
    expect(apps).toContainEqual([instanceApp.resourceId, "full"]);
  });

  it("AC-F013-1 pages through RESOURCES_PAGE_SIZE at a time, by id, across workspace and instance", async () => {
    const ws = newId("ws");
    const me = userId();
    const db = database();
    const claims = Array.from({ length: RESOURCES_PAGE_SIZE + 1 }, () =>
      claimResource(db, ws, {
        resourceType: "offer",
        resourceId: newId("ofr"),
        ownerId: me,
        scope: "personal",
      }),
    );
    await db.batch(claims as [(typeof claims)[number], ...typeof claims]);
    const first = await see(db, viewer(ws, me), "offer");
    expect(first.items).toHaveLength(RESOURCES_PAGE_SIZE);
    expect(first.next).not.toBeNull();
    const second = await see(db, viewer(ws, me), "offer", first.next);
    expect(second.items).toHaveLength(1);
    expect(second.next).toBeNull();
    const all = [...first.items, ...second.items].map((each) => each.resourceId);
    expect(all).toEqual([...all].sort());
    expect(new Set(all).size).toBe(RESOURCES_PAGE_SIZE + 1);
  });
});

describe("sharing", () => {
  it("AC-F013-2 sharing changes the scope in place, without copying, and is audited", async () => {
    const ws = newId("ws");
    const [me, colleague] = [userId(), userId()];
    const persona = await claim(ws, "persona", me, "personal");
    const correlationId = newId("cor");
    const shared = await changeScope(database(), {
      viewer: viewer(ws, me),
      resource: persona,
      scope: "shared",
      correlationId,
    });
    expect(shared).toMatchObject({ ...persona, scope: "shared", ownerId: me });
    expect(await rowsOf(ws)).toHaveLength(1);
    const seen = await see(database(), viewer(ws, colleague), "persona");
    expect(seen.items.map((each) => each.resourceId)).toEqual([persona.resourceId]);

    await changeScope(database(), {
      viewer: viewer(ws, me),
      resource: persona,
      scope: "personal",
      correlationId,
    });
    expect((await see(database(), viewer(ws, colleague), "persona")).items).toEqual([]);
    expect(
      (await auditOf(ws)).map((row) => [row.action, row.actor, row.subject, row.before, row.after]),
    ).toEqual([
      [
        "resource.shared",
        me,
        `persona:${persona.resourceId}`,
        { scope: "personal" },
        { scope: "shared" },
      ],
      [
        "resource.unshared",
        me,
        `persona:${persona.resourceId}`,
        { scope: "shared" },
        { scope: "personal" },
      ],
    ]);
  });

  it("AC-F013-2 un-sharing is refused while a campaign uses the item; sharing is not", async () => {
    const ws = newId("ws");
    const me = userId();
    const offer = await claim(ws, "offer", me, "shared");
    const usage = createUsageChecks();
    const campaign = newId("cmp");
    const remove = usage.define({
      name: "campaigns",
      usersOf: (_db, workspaceId, resource) =>
        Promise.resolve(
          workspaceId === ws && resource.resourceId === offer.resourceId ? [campaign] : [],
        ),
    });
    const change = {
      viewer: viewer(ws, me),
      resource: offer,
      scope: "personal" as const,
      correlationId: newId("cor"),
    };
    const refused = await changeScope(database(), change, { usage }).catch(
      (error: unknown) => error,
    );
    expect(refused).toMatchObject({
      code: "ownership.in_use",
      details: { usedBy: [`campaigns:${campaign}`] },
    });
    expect((await rowsOf(ws))[0]?.scope).toBe("shared");
    expect(await auditOf(ws)).toEqual([]);

    remove();
    expect((await changeScope(database(), change, { usage })).scope).toBe("personal");
  });

  it("AC-F013-2 only the owner changes the scope; others are refused or not told it exists", async () => {
    const ws = newId("ws");
    const [me, colleague] = [userId(), userId()];
    const shared = await claim(ws, "persona", me, "shared");
    const personal = await claim(ws, "persona", me, "personal");
    const as = (who: string, resource: typeof shared, admin = false) =>
      changeScope(database(), {
        viewer: viewer(ws, who, admin),
        resource,
        scope: "personal",
        correlationId: newId("cor"),
      });
    expect(await code(as(colleague, shared, true))).toBe("ownership.not_owner");
    expect(await code(as(colleague, personal, true))).toBe("resource.not_found");
    expect(await code(as(me, { ...shared, resourceId: newId("prs") }))).toBe("resource.not_found");
    expect(await code(as(me, shared))).toBe("ok");
  });

  it("refuses a scope the kind cannot take", async () => {
    const ws = newId("ws");
    const admin = userId();
    const app = await claim(ws, "provider_app", admin, "shared");
    expect(
      await code(
        changeScope(database(), {
          viewer: viewer(ws, admin),
          resource: app,
          scope: "personal",
          correlationId: newId("cor"),
        }),
      ),
    ).toBe("ownership.scope_not_allowed");
  });
});

describe("private mailbox content", () => {
  it("AC-F013-4 is never returned to admins unless the setting allows it, and each such read is audited", async () => {
    const ws = newId("ws");
    const [owner, admin, member] = [userId(), userId(), userId()];
    const mailbox = await claim(ws, "mailbox", owner, "personal");
    const read = (who: ReturnType<typeof viewer>) =>
      authorizeContentRead(database(), {
        viewer: who,
        resource: mailbox,
        correlationId: newId("cor"),
      });

    expect(await read(viewer(ws, owner))).toBe("full");
    expect(await code(read(viewer(ws, admin, true, false)))).toBe("auth.forbidden");
    expect(await code(read(viewer(ws, member)))).toBe("resource.not_found");
    expect(await auditOf(ws)).toEqual([]);

    expect(await read(viewer(ws, admin, true, true))).toBe("audited");
    expect(await read(viewer(ws, admin, true, true))).toBe("audited");
    const audit = (await auditOf(ws)).map((row) => [row.action, row.actor, row.subject]);
    expect(audit).toEqual([
      ["private_content.read", admin, `mailbox:${mailbox.resourceId}`],
      ["private_content.read", admin, `mailbox:${mailbox.resourceId}`],
    ]);
  });

  it("AC-F013-4 a shared mailbox's content is every member's, with no audit", async () => {
    const ws = newId("ws");
    const mailbox = await claim(ws, "mailbox", userId(), "shared");
    expect(
      await authorizeContentRead(database(), {
        viewer: viewer(ws, userId()),
        resource: mailbox,
        correlationId: newId("cor"),
      }),
    ).toBe("full");
    expect(await auditOf(ws)).toEqual([]);
  });
});

describe("query plans", () => {
  async function plan(query: { toSQL(): { sql: string; params: unknown[] } }) {
    const { sql, params } = query.toSQL();
    const { results } = await env.DB.prepare(`explain query plan ${sql}`)
      .bind(...params)
      .all<{ detail: string }>();
    return results.map((row) => row.detail).join("\n");
  }

  it("CL-DATA-03 the list views read through an index starting with workspace_id", async () => {
    const ws = newId("ws");
    const db = database();
    for (const admin of [false, true]) {
      const [own, instance] = visibleQueries(db, viewer(ws, userId(), admin), {
        type: "mailbox",
        read: from("mbx_0"),
      });
      expect(await plan(own)).toMatch(/USING INDEX resource_scopes_workspace_type/);
      expect(await plan(instance)).toMatch(/USING INDEX resource_scopes_workspace_type/);
    }
    expect(await plan(awaitingTransferQuery(db, ws, from(null)))).toMatch(
      /USING INDEX resource_scopes_workspace_state/,
    );
  });
});
