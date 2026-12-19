// T-039: the sequences API (F-032) against the fake BuildBase: sequences and
// their versions, manual enrolment by address, listing and stopping
// enrolments, each route behind its key (docs/permissions.md). A recording
// stand-in replaces the Workflows; nothing leaves for a mail host.
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { recordingQueues } from "../../events/fixtures/queues.ts";
import { complianceFooterFor } from "./fixtures/footer.ts";
import { teamWithMailboxes, useNotifications } from "../notifications/fixtures/notifications.ts";
import { suppressAddress } from "../suppression/index.ts";
import { recordingRuns } from "./fixtures/sequences.ts";
import { setSequenceRunsFactory } from "./http/index.ts";
import { env } from "cloudflare:workers";

const { api } = useNotifications();
const runs = recordingRuns();
let previous: ReturnType<typeof setSequenceRunsFactory> | null = null;
beforeAll(() => {
  previous = setSequenceRunsFactory(() => Promise.resolve(runs));
});
afterAll(() => {
  if (previous !== null) setSequenceRunsFactory(previous);
});

const STEPS = [
  { delayDays: 0, subject: "{{company}} payments", body: "Hi {{first_name}}, a short question." },
  { delayDays: 3, subject: null, body: "Hi {{first_name}}, following up." },
];

type Team = Awaited<ReturnType<typeof teamWithMailboxes>>;

async function post(team: Team, user: Team["member"], path: string, body: unknown) {
  return await team.as(user, path, { method: "POST", body: JSON.stringify(body) });
}

async function created(team: Team): Promise<{ id: string; version: number }> {
  await complianceFooterFor(team.workspaceId);
  const response = await post(team, team.member, "/v1/sequences", {
    name: "Payments",
    steps: STEPS,
  });
  expect(response.status).toBe(201);
  return await response.json<{ id: string; version: number }>();
}

function prospect(): string {
  return `priya-${crypto.randomUUID().slice(0, 8)}@northwind.example`;
}

describe("sequences", () => {
  it("CL-SEC-01 reading needs resources.read; creating, editing and enrolling need campaigns.launch", async () => {
    const team = await teamWithMailboxes(api);
    const sequence = await created(team);
    expect((await team.as(team.reviewer, "/v1/sequences")).status).toBe(200);
    expect((await team.as(team.reviewer, `/v1/sequences/${sequence.id}`)).status).toBe(200);
    const refused = await post(team, team.reviewer, "/v1/sequences", { name: "No", steps: STEPS });
    expect(refused.status).toBe(403);
    const [box] = team.boxes;
    const enrol = await post(team, team.reviewer, `/v1/sequences/${sequence.id}/enrollments`, {
      email: prospect(),
      mailboxId: box?.id,
      timeZone: "Europe/Berlin",
    });
    expect(enrol.status).toBe(403);
  });

  it("AC-F032-4 an edit saves a new version; the old one stays readable; a stale edit answers 409", async () => {
    const team = await teamWithMailboxes(api);
    const sequence = await created(team);
    expect(sequence.version).toBe(1);
    const edit = (version: number) =>
      team.as(team.admin, `/v1/sequences/${sequence.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: "Payments v2", steps: STEPS.slice(0, 1), version }),
      });
    const saved = await edit(1);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ version: 2, stepsVersion: 2, name: "Payments v2" });
    expect((await edit(1)).status).toBe(409);
    const old = await team.as(team.member, `/v1/sequences/${sequence.id}?version=1`);
    expect(await old.json()).toMatchObject({
      version: 2,
      stepsVersion: 1,
      steps: STEPS.map((step, index) => ({ ...step, position: index + 1 })),
    });
    const listed = await team.as(team.member, "/v1/sequences");
    const list = await listed.json<{
      items: { id: string; version: number }[];
      next: string | null;
    }>();
    expect(list.items).toEqual([expect.objectContaining({ id: sequence.id, version: 2 })]);
    expect(list.next).toBeNull();
  });

  it("refuses steps it could never send: no subject on the first email, a subject on a follow-up, broken slots", async () => {
    const team = await teamWithMailboxes(api);
    for (const steps of [
      [{ ...STEPS[0], subject: null }],
      [STEPS[0], { ...STEPS[1], subject: "Again" }],
      [{ ...STEPS[0], body: "Hi {{first name}}" }],
      [],
    ])
      expect((await post(team, team.member, "/v1/sequences", { name: "Bad", steps })).status).toBe(
        400,
      );
  });
});

describe("manual enrolment", () => {
  it("CR-123 DATA-1 two enrolments of one address at once leave one running; the other is told it is already enrolled", async () => {
    const team = await teamWithMailboxes(api, ["shared"]);
    const sequence = await created(team);
    const [box] = team.boxes;
    if (box === undefined) throw new Error("no mailbox");
    const email = prospect();
    const body = {
      email,
      mailboxId: box.id,
      timeZone: "Europe/Berlin",
      values: { data: { first_name: "Priya", company: "Northwind" } },
    };
    const path = `/v1/sequences/${sequence.id}/enrollments`;
    const answers = await Promise.all([1, 2, 3].map(() => post(team, team.admin, path, body)));
    const statuses = answers.map((answer) => answer.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    const listed = await (
      await team.as(team.admin, path)
    ).json<{ items: { email: string; status: string }[] }>();
    expect(
      listed.items.filter((item) => item.email === email && item.status === "active"),
    ).toHaveLength(1);
  });

  it("AC-F032-1 enrols a contact by address in the current version and starts its Workflow with the API origin", async () => {
    const team = await teamWithMailboxes(api, ["shared"]);
    const sequence = await created(team);
    const [box] = team.boxes;
    if (box === undefined) throw new Error("no mailbox");
    const email = prospect();
    const response = await post(team, team.admin, `/v1/sequences/${sequence.id}/enrollments`, {
      email: email.toUpperCase(),
      name: "Priya Shah",
      mailboxId: box.id,
      timeZone: "Europe/Berlin",
      values: { data: { first_name: "Priya", company: "Northwind" } },
    });
    expect(response.status).toBe(201);
    const enrollment = await response.json<{ id: string }>();
    expect(enrollment).toMatchObject({
      sequenceId: sequence.id,
      sequenceVersion: 1,
      email,
      timeZone: "Europe/Berlin",
      status: "active",
      stepsSent: 0,
    });
    const started = runs.started.at(-1);
    expect(started).toMatchObject({ enrollmentId: enrollment.id, workspaceId: team.workspaceId });
    expect(started?.baseUrl).toMatch(/^https?:\/\//);

    // The same address cannot run twice in the workspace.
    const again = await post(team, team.admin, `/v1/sequences/${sequence.id}/enrollments`, {
      email,
      mailboxId: box.id,
      timeZone: "Europe/Berlin",
    });
    expect(again.status).toBe(409);

    const listed = await team.as(team.reviewer, `/v1/sequences/${sequence.id}/enrollments`);
    const list = await listed.json<{ items: { id: string }[] }>();
    expect(list.items.map((item) => item.id)).toEqual([enrollment.id]);

    const stopped = await team.as(team.member, `/v1/enrollments/${enrollment.id}/stop`, {
      method: "POST",
    });
    expect(await stopped.json()).toMatchObject({
      status: "stopped",
      stopReason: "stopped_by_person",
    });
    expect(runs.woken).toContain(enrollment.id);
    expect(
      (
        await post(team, team.admin, `/v1/sequences/${sequence.id}/enrollments`, {
          email,
          mailboxId: box.id,
          timeZone: "Europe/Berlin",
        })
      ).status,
    ).toBe(201);
  });

  it("CR-123 FLOW-2 refuses to enrol outside a campaign until the workspace has a compliance footer", async () => {
    const team = await teamWithMailboxes(api, ["shared"]);
    const [box] = team.boxes;
    if (box === undefined) throw new Error("no mailbox");
    const saved = await post(team, team.member, "/v1/sequences", {
      name: "No footer",
      steps: STEPS,
    });
    const { id } = await saved.json<{ id: string }>();
    const path = `/v1/sequences/${id}/enrollments`;
    const startedBefore = runs.started.length;
    const refused = await post(team, team.admin, path, {
      email: prospect(),
      mailboxId: box.id,
      timeZone: "Europe/Berlin",
    });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: { code: "sequence.footer_required" } });
    expect(runs.started).toHaveLength(startedBefore);
    await complianceFooterFor(team.workspaceId);
    expect(
      (
        await post(team, team.admin, path, {
          email: prospect(),
          mailboxId: box.id,
          timeZone: "Europe/Berlin",
        })
      ).status,
    ).toBe(201);
  });

  it("CL-SEC-05 refuses another member's private mailbox, a suppressed address and an unknown time zone", async () => {
    const team = await teamWithMailboxes(api, ["personal"]);
    const sequence = await created(team);
    const [box] = team.boxes;
    if (box === undefined) throw new Error("no mailbox");
    const path = `/v1/sequences/${sequence.id}/enrollments`;
    // The member's private mailbox: the admin may not send from it; its owner may.
    expect(
      (
        await post(team, team.admin, path, {
          email: prospect(),
          mailboxId: box.id,
          timeZone: "Europe/Berlin",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await post(team, team.member, path, {
          email: prospect(),
          mailboxId: box.id,
          timeZone: "Europe/Berlin",
        })
      ).status,
    ).toBe(201);

    const suppressed = prospect();
    await suppressAddress(
      {
        runtime: createEventRuntime(env, { producers: recordingQueues().producers }),
        logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
      },
      {
        workspaceId: team.workspaceId,
        address: suppressed,
        reason: "unsubscribed",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    const refused = await post(team, team.member, path, {
      email: suppressed,
      mailboxId: box.id,
      timeZone: "Europe/Berlin",
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "sequence.address_suppressed" } });
    const badZone = await post(team, team.member, path, {
      email: prospect(),
      mailboxId: box.id,
      timeZone: "Mars/Olympus",
    });
    expect(badZone.status).toBe(400);
    // CR-139: no time zone given and none stored for the contact: refused, never UTC.
    const noZone = await post(team, team.member, path, { email: prospect(), mailboxId: box.id });
    expect(noZone.status).toBe(422);
    expect(await noZone.json()).toMatchObject({ error: { code: "sequence.time_zone_needed" } });
    const unknown = await post(team, team.member, `/v1/sequences/${newId("seq")}/enrollments`, {
      email: prospect(),
      mailboxId: box.id,
      timeZone: "Europe/Berlin",
    });
    expect(unknown.status).toBe(404);
  });
});
