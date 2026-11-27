import { AppError } from "@ce/core/errors";
import {
  createDatabase,
  mailboxCredentials,
  mailboxes,
  messages,
  resourceScopes,
  sendingDomainRechecks,
  sendingDomains,
  settings,
  threadParticipants,
  threads,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { createFakeBuildBase } from "../../buildbase/index.ts";
import { seedDemo } from "../index.ts";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { demoWorkspaceId, seedDemoDatabase } from "./seed.ts";
import { demoTarget } from "./target.ts";
import {
  demoDomainId,
  demoMailboxId,
  ownershipWriter,
  workspaceWriter,
  type DemoWriter,
} from "./writers.ts";
const NOW = Date.UTC(2026, 10, 15);
const DAY = 24 * 60 * 60 * 1000;
const now = () => NOW;
function setup() {
  const sqlite = sqliteD1();
  return { ...sqlite, db: createDatabase(sqlite.d1, { now }) };
}
describe("demoTarget", () => {
  it("T-071 is the founder workspace the fake BuildBase of pnpm dev serves", () => {
    const [founder] = seedDemo(createFakeBuildBase());
    expect(demoTarget()).toEqual({
      buildBaseWorkspaceId: founder?.workspace._id,
      ownerId: founder?.owner._id,
      owner: { name: "Fran Founder", email: "founder@example.com" },
    });
  });
});
describe("seedDemoDatabase", () => {
  it("T-071 provisions the demo workspace as BuildBase's webhook would, through the scoped repository", async () => {
    const { db, query } = setup();
    const result = await seedDemoDatabase(db, { now });
    const target = demoTarget();
    expect(result.provisioned).toBe(true);
    expect(result.workspaceId).toBe(demoWorkspaceId());
    const rows = query(
      "select workspace_id, section, value, updated_by from settings where section != 'models' order by section",
    );
    expect(rows).toEqual([
      {
        workspace_id: result.workspaceId,
        section: "workspace",
        // The exact shape provisioning's strict schema reads (apps/api provisioning/records.ts).
        value: JSON.stringify({
          buildBaseWorkspaceId: target.buildBaseWorkspaceId,
          status: "active",
          provisionedAt: NOW,
          archivedAt: null,
        }),
        updated_by: "demo-seed",
      },
      {
        workspace_id: null,
        section: `workspace_directory:${target.buildBaseWorkspaceId}`,
        value: JSON.stringify({ workspaceId: result.workspaceId }),
        updated_by: "demo-seed",
      },
    ]);
    expect(query("select workspace_id, actor, action from audit_log")).toEqual([
      { workspace_id: result.workspaceId, actor: "demo-seed", action: "workspace.provisioned" },
    ]);
    const [event] = query("select workspace_id, type, payload from outbox_events");
    expect(event).toMatchObject({
      workspace_id: result.workspaceId,
      type: "workspace.provisioned",
    });
    expect(event?.payload).toBe(JSON.stringify({ workspaceId: result.workspaceId }));
  });
  it("T-071 records the offer and persona as shared, owned by the workspace's owner", async () => {
    const { db } = setup();
    const result = await seedDemoDatabase(db, { now });
    const rows = (await db.forWorkspace(result.workspaceId).select(resourceScopes)).filter(
      (row) => row.resourceType !== "mailbox",
    );
    expect(
      rows.map(({ resourceType, resourceId, ownerId, scope, state }) => ({
        resourceType,
        resourceId,
        ownerId,
        scope,
        state,
      })),
    ).toEqual([
      {
        resourceType: "offer",
        resourceId: result.data.offer.id,
        ownerId: demoTarget().ownerId,
        scope: "shared",
        state: "active",
      },
      {
        resourceType: "persona",
        resourceId: result.data.persona.id,
        ownerId: demoTarget().ownerId,
        scope: "shared",
        state: "active",
      },
    ]);
    expect(result.written).toEqual([
      { writer: "workspace", rows: 4 },
      { writer: "ownership", rows: 2 },
      { writer: "offers", rows: 4 },
      { writer: "personas", rows: 4 },
      { writer: "companies", rows: 18 },
      { writer: "contact_emails", rows: 10 },
      { writer: "research", rows: 17 },
      { writer: "fit", rows: 7 },
      { writer: "angles", rows: 10 },
      { writer: "mailboxes", rows: 3 },
      { writer: "sending_domains", rows: 2 },
      { writer: "threads", rows: 20 },
      { writer: "models", rows: 5 },
      { writer: "triage", rows: 5 },
      { writer: "inbox", rows: 23 },
      { writer: "drafts", rows: 9 },
      { writer: "team_mailboxes", rows: 6 },
      { writer: "sequences", rows: 21 },
      { writer: "review", rows: 14 },
      { writer: "campaigns", rows: 9 },
      { writer: "results", rows: 370 },
      { writer: "accounts", rows: 6 },
    ]);
  });
  it("T-023 seeds the owner's sending mailbox, connected with SMTP and IMAP and shared", async () => {
    const { db } = setup();
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const target = demoTarget();
    const owned = (await workspace.select(mailboxes)).find((row) => row.id === demoMailboxId());
    expect(owned).toMatchObject({
      address: "founder@example.com",
      displayName: "Fran Founder",
      provider: "smtp",
      connectedBy: target.ownerId,
      removedAt: null,
    });
    const credentials = await workspace.select(mailboxCredentials);
    const smtp = { kind: "password", smtpPort: 465, imapPort: 993 };
    expect(credentials.find((row) => row.mailboxId === demoMailboxId())).toMatchObject(smtp);
    const owners = await workspace.select(resourceScopes);
    expect(owners.find((row) => row.resourceId === demoMailboxId())).toMatchObject({
      resourceId: demoMailboxId(),
      ownerId: target.ownerId,
      scope: "shared",
      state: "active",
    });
  });
  it("T-028 seeds the demo mailbox's sending domain, failing its DMARC check, due for its daily recheck", async () => {
    const { db } = setup();
    const result = await seedDemoDatabase(db, { now });
    const [domain] = await db.forWorkspace(result.workspaceId).select(sendingDomains);
    expect(domain).toMatchObject({
      id: demoDomainId(),
      domain: "example.com",
      status: "failing",
      checkedAt: NOW,
      failingSince: NOW,
      addedBy: demoTarget().ownerId,
    });
    const checks = domain?.checks;
    expect([
      checks?.mx.status,
      checks?.spf.status,
      checks?.dkim.status,
      checks?.dmarc.status,
    ]).toEqual(["pass", "pass", "pass", "missing"]);
    expect(await db.forInstance().select(sendingDomainRechecks)).toMatchObject([
      { domainId: demoDomainId(), domainWorkspaceId: result.workspaceId, dueAt: NOW + DAY },
    ]);
  });
  it("T-031 seeds the five demo threads in the demo mailbox: opened by the cold email, the reply in each", async () => {
    const { db } = setup();
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const rows = await workspace.select(threads);
    expect(rows).toHaveLength(result.data.threads.length);
    const [first] = result.data.threads;
    const [opening, reply] = first?.messages ?? [];
    expect(rows.find((row) => row.id === first?.id)).toMatchObject({
      mailboxId: demoMailboxId(),
      originMessageId: opening?.id,
      startedBy: "us",
      subject: first?.subject,
      contactId: first?.contactId,
      companyId: first?.companyId,
      lastInboundAt: Date.parse(reply?.sentAt ?? ""),
    });
    const stored = await workspace.select(messages);
    const inbound = stored.find((row) => row.id === reply?.id);
    const outbound = stored.find((row) => row.id === opening?.id);
    expect(outbound).toMatchObject({ direction: "outbound", status: "sent", threadId: first?.id });
    expect(inbound).toMatchObject({
      direction: "inbound",
      status: "received",
      threadId: first?.id,
      inReplyTo: outbound?.rfcMessageId,
      fromAddress: reply?.from.email.toLowerCase(),
    });
    expect(await workspace.select(threadParticipants)).toHaveLength(result.data.threads.length);
  });
  it("T-071 seeding again changes nothing: same workspace, provisioned once", async () => {
    const { db, query } = setup();
    const first = await seedDemoDatabase(db, { now });
    const second = await seedDemoDatabase(db, { now });
    expect(second.workspaceId).toBe(first.workspaceId);
    expect(second.provisioned).toBe(false);
    expect(second.data).toEqual(first.data);
    expect(query("select count(*) as n from settings")).toEqual([{ n: 3 }]);
    expect(query("select count(*) as n from outbox_events")).toEqual([{ n: 1 }]);
    expect(query("select count(*) as n from resource_scopes")).toEqual([{ n: 5 }]);
    expect(query("select count(*) as n from mailboxes")).toEqual([{ n: 3 }]);
    expect(query("select count(*) as n from sending_domains")).toEqual([{ n: 1 }]);
    expect(query("select count(*) as n from sending_domain_rechecks")).toEqual([{ n: 1 }]);
    expect(query("select count(*) as n from threads")).toEqual([{ n: 5 }]);
    expect(query("select count(*) as n from messages")).toEqual([{ n: 10 }]);
  });
  it("T-071 a workspace BuildBase already provisioned is seeded in place", async () => {
    const { db, query } = setup();
    const target = demoTarget();
    const workspaceId = "ws_01JC7Z0000000000000000000A";
    await db.batch([
      db.forInstance().insert(settings, {
        section: `workspace_directory:${target.buildBaseWorkspaceId}`,
        value: { workspaceId },
      }),
      db.forWorkspace(workspaceId).insert(settings, {
        section: "workspace",
        value: {
          buildBaseWorkspaceId: target.buildBaseWorkspaceId,
          status: "active",
          provisionedAt: 1,
          archivedAt: null,
        },
      }),
    ]);
    const result = await seedDemoDatabase(db, { now });
    expect(result.workspaceId).toBe(workspaceId);
    expect(result.provisioned).toBe(false);
    expect(query("select count(*) as n from outbox_events")).toEqual([{ n: 0 }]);
    expect(query("select distinct workspace_id from resource_scopes")).toEqual([
      { workspace_id: workspaceId },
    ]);
  });
  it("T-071 leaves an archived demo workspace alone", async () => {
    const { db, query } = setup();
    const first = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(first.workspaceId);
    await db.batch([
      workspace.update(settings, {
        value: {
          buildBaseWorkspaceId: first.buildBaseWorkspaceId,
          status: "archived",
          provisionedAt: NOW,
          archivedAt: NOW,
        },
      }),
    ]);
    await expect(seedDemoDatabase(db, { now })).rejects.toThrow(AppError);
    await expect(seedDemoDatabase(db, { now })).rejects.toThrow(/archived/);
    expect(query("select count(*) as n from resource_scopes")).toEqual([{ n: 5 }]);
    expect(query("select count(*) as n from mailboxes")).toEqual([{ n: 3 }]);
  });
  it("T-071 writes all or nothing: one failing writer leaves the database as it was", async () => {
    const { db, query } = setup();
    const failing: DemoWriter = {
      name: "failing",
      write(context) {
        // A second row for the offer breaks the primary key, so the batch fails.
        context.uow.add(
          context.db.forWorkspace(context.workspaceId).insert(resourceScopes, {
            resourceType: "offer",
            resourceId: context.data.offer.id,
            ownerId: null,
            scope: "shared",
          }),
        );
        return 1;
      },
    };
    await expect(
      seedDemoDatabase(db, { now, writers: [workspaceWriter, ownershipWriter, failing] }),
    ).rejects.toThrow(AppError);
    for (const table of ["settings", "audit_log", "outbox_events", "resource_scopes"])
      expect(query(`select count(*) as n from ${table}`)).toEqual([{ n: 0 }]);
  });
});
