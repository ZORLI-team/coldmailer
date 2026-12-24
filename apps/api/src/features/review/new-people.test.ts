// CR-175: people added to a company after its research. The company was
// researched for the persona, so research never offers it again; the new
// person is listed, their first email is written from the evidence the run
// saved (no site read, no new score, nobody else written to again) and
// waits in Review. The fake web and model server; no real host or model.
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import type { EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { angles, companies, contactEmails, contacts, dncDomains, eq, fitScores } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { runHandler } from "../../events/run-handler.ts";
import { useHostedBilling } from "../../platform/billing/fixtures/hosted.ts";
import { researchRuntimeOn } from "../../workflows/research/deps.ts";
import { member } from "../../workflows/research/fixtures/research.ts";
import {
  ANGLE_PROMPT,
  angleExtraction,
  angleSetUp,
  cleanAngle,
  db,
  FIT_PROMPT,
  fitAnswer,
  researched,
  send,
  server,
  useContacts,
  useResearch,
  web,
} from "../angles/fixtures/angles.ts";
import { dns, knownPerson } from "../contacts/fixtures/contacts.ts";
import { outboxEvents, tasks } from "@ce/db";
import { letAgentsResearch } from "../tasks/fixtures/research.ts";
import { newPersonWriter } from "./new-people/handler.ts";

useResearch();
useContacts();
const hosted = useHostedBilling();

interface NewPeopleBody {
  items: { contactId: string; name: string | null; companyName: string; blocked: string | null }[];
  more: boolean;
  requested?: string[];
}

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
const angleCalls = () => server.calls.filter((call) => ANGLE_PROMPT.test(call.prompt));

/** Northwind researched with Daniel's first email written, then `name` added. */
async function withNewPerson(name = "Priya Shah") {
  const setUp = await angleSetUp();
  dns.set(setUp.domain, "MX", [`10 mx.${setUp.domain}.`]);
  server.reply({ content: angleExtraction() });
  server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
  server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
  const { params } = await researched(setUp);
  const as = { ...member(setUp.workspaceId), userId: setUp.persona.actor };
  const added = await personAt(setUp, name);
  return { ...setUp, as, added, runId: params.runId, path: `/v1/personas/${setUp.persona.id}` };
}
type SetUp = Awaited<ReturnType<typeof withNewPerson>>;

const personAt = (
  at: { workspaceId: Id<"ws">; companyId: Id<"co">; domain: string },
  name: string,
) =>
  knownPerson(at.workspaceId, at.companyId, {
    name,
    email: `${name.toLowerCase().replace(" ", ".")}@${at.domain}`,
    title: "Head of Finance",
  });

const listed = async (s: SetUp) =>
  await (await send("GET", `${s.path}/new-people`, s.as)).json<NewPeopleBody>();
const ask = (s: SetUp, body: unknown = {}) =>
  send("POST", `${s.path}/new-people/first-emails`, s.as, body);

async function requestedEvents(workspaceId: Id<"ws">): Promise<EventEnvelope[]> {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { where: eq(outboxEvents.type, "angle.requested") });
  return rows as unknown as EventEnvelope[];
}

/** Hands the workspace's requests to the handler, as the research queue does. */
async function deliver(workspaceId: Id<"ws">) {
  for (const event of await requestedEvents(workspaceId))
    await runHandler(researchRuntimeOn(env), event, newPersonWriter(), 1, logger);
}

const anglesIn = (workspaceId: Id<"ws">) => db().forWorkspace(workspaceId).select(angles);

describe("people added after their company's research", () => {
  it("CR-175 lists them, writes their first email from the saved research and puts them in Review", async () => {
    const s = await withNewPerson();
    // Research itself never offers the company again: this was the dead end.
    expect(await (await send("GET", `${s.path}/research`, s.as)).json()).toMatchObject({
      waiting: 0,
    });
    expect(await listed(s)).toMatchObject({
      items: [
        {
          contactId: s.added,
          name: "Priya Shah",
          companyName: "Northwind Studio",
          blocked: null,
        },
      ],
      more: false,
    });

    const visits = web.requested.length;
    const calls = server.calls.length;
    server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
    const asked = await ask(s);
    expect(asked.status).toBe(202);
    expect((await asked.json<NewPeopleBody>()).requested).toEqual([s.added]);
    // The request asks no model; the queue does, once, and reads no page.
    expect(server.calls).toHaveLength(calls);
    await deliver(s.workspaceId);
    expect(server.calls).toHaveLength(calls + 1);
    expect(web.requested).toHaveLength(visits);

    const rows = await anglesIn(s.workspaceId);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.contactId === s.added)).toMatchObject({
      runId: s.runId,
      status: "ready",
      offerId: s.offerId,
      claims: expect.arrayContaining([
        expect.objectContaining({
          sources: [expect.objectContaining({ id: `${s.companyId}/research/1/evidence/2` })],
        }),
      ]) as unknown,
    });
    const [address] = await db()
      .forWorkspace(s.workspaceId)
      .select(contactEmails, { where: eq(contactEmails.contactId, s.added) });
    expect(address).toMatchObject({ status: "valid", source: "import" });
    const queue = await (
      await send("GET", "/v1/review", s.as)
    ).json<{ items: { contactId: string }[] }>();
    expect(queue.items.map((item) => item.contactId)).toContain(s.added);
    expect((await listed(s)).items).toEqual([]);
    expect((await ask(s)).status).toBe(422);
  });

  it("CR-185 their first email becomes a task where the workspace's agents write them", async () => {
    const s = await withNewPerson();
    await letAgentsResearch(s.workspaceId);
    const calls = server.calls.length;
    expect((await ask(s)).status).toBe(202);
    await deliver(s.workspaceId);
    expect(server.calls).toHaveLength(calls);
    expect(await db().forWorkspace(s.workspaceId).select(tasks)).toMatchObject([
      {
        status: "open",
        contactId: s.added,
        runId: s.runId,
        title: "Write to Priya Shah at Northwind Studio",
      },
    ]);
  });

  it("CR-175 a repeated request writes nobody twice", async () => {
    const s = await withNewPerson();
    await ask(s);
    await ask(s);
    server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
    const before = angleCalls().length;
    await deliver(s.workspaceId);
    expect(await requestedEvents(s.workspaceId)).toHaveLength(2);
    expect(angleCalls()).toHaveLength(before + 1);
    expect(await anglesIn(s.workspaceId)).toHaveLength(2);
  });

  it("CR-175 a company takes MAX_CONTACTS_PER_COMPANY people; the next is listed as company_full and not written to", async () => {
    const s = await withNewPerson();
    const names = ["Ana Lima", "Tom Becker", "Lena Fischer"];
    for (const name of names.slice(0, MAX_CONTACTS_PER_COMPANY - 1)) await personAt(s, name);
    const { items } = await listed(s);
    // Daniel has one place already.
    expect(items.map((item) => item.blocked)).toEqual([null, null, "company_full"]);
    const full = items.at(-1)?.contactId ?? "";
    expect((await ask(s, { contactIds: [full] })).status).toBe(422);
    const asked = await (await ask(s)).json<NewPeopleBody>();
    expect(asked.requested).toEqual(items.slice(0, 2).map((item) => item.contactId));
  });

  it("CR-175 leaves out closed contacts, archived, do-not-contact and turned away companies", async () => {
    const s = await withNewPerson();
    const data = db();
    const workspace = data.forWorkspace(s.workspaceId);
    const hidden = async () => (await listed(s)).items;
    await data.batch([workspace.update(contacts, { status: "closed" }, eq(contacts.id, s.added))]);
    expect(await hidden()).toEqual([]);
    await data.batch([
      workspace.update(contacts, { status: "new" }, eq(contacts.id, s.added)),
      workspace.update(companies, { archivedAt: 1 }, eq(companies.id, s.companyId)),
    ]);
    expect(await hidden()).toEqual([]);
    await data.batch([
      workspace.update(companies, { archivedAt: null }, eq(companies.id, s.companyId)),
      workspace.insert(dncDomains, { domain: s.domain, source: "manual", addedBy: "test" }),
    ]);
    expect(await hidden()).toEqual([]);
    await data.batch([workspace.delete(dncDomains, eq(dncDomains.domain, s.domain))]);
    expect(await hidden()).toHaveLength(1);
    // Turned away after the request: the queue writes nothing.
    await ask(s);
    await data.batch([
      workspace.update(fitScores, { status: "rejected" }, eq(fitScores.companyId, s.companyId)),
    ]);
    const before = angleCalls().length;
    await deliver(s.workspaceId);
    expect(angleCalls()).toHaveLength(before);
    expect(await hidden()).toEqual([]);
  });

  it("CR-175 AC-F050-1 without credits no model is asked and the person stays listed", async () => {
    const t = hosted();
    t.credits(1000);
    const s = await withNewPerson();
    await ask(s);
    t.credits(0);
    const before = angleCalls().length;
    await deliver(s.workspaceId);
    expect(angleCalls()).toHaveLength(before);
    expect((await listed(s)).items).toHaveLength(1);
  });

  it("CL-SEC-01 CR-175 reading needs resources.read, asking offers.update; another member's personal persona is not there", async () => {
    const s = await withNewPerson();
    const list = `${s.path}/new-people`;
    expect((await send("GET", list, { ...s.as, deny: "resources.read" })).status).toBe(403);
    const editing = { ...s.as, deny: "offers.update" as const };
    expect((await send("POST", `${list}/first-emails`, editing, {})).status).toBe(403);
    const other = member(s.workspaceId);
    expect((await send("GET", list, other)).status).toBe(404);
    expect((await send("POST", `${list}/first-emails`, other, {})).status).toBe(404);
  });
});
