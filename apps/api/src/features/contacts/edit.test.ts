// CR-163: editing a contact. What is left out stays; a new name or time zone
// reaches the sequences they are in; a new address is checked, and refused
// while they are being emailed, when it is taken, or when either address
// opted out (one that bounced may be corrected).
import { newId, type Id } from "@ce/core/ids";
import { contactEmails, contacts, enrollments, eq, suppressions } from "@ce/db";
import { describe, expect, it } from "vitest";
import { addressHashOf } from "../suppression/index.ts";
import {
  clock,
  contactSetUp,
  db,
  dns,
  knownPerson,
  member,
  send,
  useContacts,
  useResearch,
} from "./fixtures/contacts.ts";

useResearch();
useContacts();

interface Edited {
  contact: { name: string; firstName: string | null; timeZone: string | null; email: string };
  email: { address: string; status: string; source: string; enrollable: boolean } | null;
}

async function person(name = "Daniel Okafor") {
  const setUp = await contactSetUp();
  const email = `daniel@${setUp.domain}`;
  const contactId = await knownPerson(setUp.workspaceId, setUp.companyId, { name, email });
  const as = member(setUp.workspaceId);
  const edit = (body: unknown) => send("PATCH", `/v1/contacts/${contactId}`, as, body);
  return { ...setUp, as, email, contactId, edit };
}

async function codeOf(response: Response) {
  return (await response.json<{ error: { code: string } }>()).error.code;
}

async function enrolled(setUp: Awaited<ReturnType<typeof person>>, data: Record<string, string>) {
  const id = newId("enr");
  const database = db();
  await database.batch([
    database.forWorkspace(setUp.workspaceId).insert(enrollments, {
      id,
      sequenceId: newId("seq"),
      sequenceVersion: 1,
      mailboxId: newId("mbx"),
      address: setUp.email,
      addressHash: await addressHashOf(setUp.email),
      name: "Daniel Okafor",
      companyDomain: setUp.domain,
      contactId: setUp.contactId,
      companyId: setUp.companyId,
      timeZone: "Europe/London",
      values: { data, ai: { opener: "Hello" } },
      status: "active",
      pauseReason: null,
      resumeAt: null,
      stopReason: null,
      stepsSent: 1,
      lastSentAt: clock.now(),
      firstMessageId: null,
      threadSubject: null,
      rfcMessageIds: [],
      providerThreadId: null,
      repliesSeenAt: clock.now(),
      sendAttempts: 0,
      enrolledBy: setUp.as.userId,
      endedAt: null,
    }),
  ]);
  return id;
}

async function suppressed(address: string, reason: "unsubscribed" | "bounced", from: Id<"ws">) {
  const database = db();
  await database.batch([
    database.forInstance().insert(suppressions, {
      addressHash: await addressHashOf(address),
      reason,
      sourceWorkspaceId: from,
      suppressedAt: clock.now(),
    }),
  ]);
}

describe("PATCH /v1/contacts/{id}", () => {
  it("CR-163 changes only what is named; a new name forgets the old first name", async () => {
    const setUp = await person();
    const zone = await setUp.edit({ timeZone: "Europe/Berlin", title: "Finance Director" });
    expect(zone.status).toBe(200);
    expect((await zone.json<Edited>()).contact).toMatchObject({
      name: "Daniel Okafor",
      firstName: "Daniel",
      title: "Finance Director",
      timeZone: "Europe/Berlin",
      email: setUp.email,
    });
    const renamed = await (await setUp.edit({ name: "Danielle Okafor" })).json<Edited>();
    expect(renamed.contact).toMatchObject({ name: "Danielle Okafor", firstName: null });
    const both = await setUp.edit({ name: "Daniel Okafor", firstName: "Dan" });
    expect((await both.json<Edited>()).contact.firstName).toBe("Dan");
  });

  it("CR-163 a new address is lower-cased, checked, and replaces the old one's check", async () => {
    const setUp = await person();
    const next = `Dan.Okafor@${setUp.domain}`;
    const response = await setUp.edit({ email: next });
    expect(response.status).toBe(200);
    expect(await response.json<Edited>()).toMatchObject({
      contact: { email: next.toLowerCase() },
      email: { address: next.toLowerCase(), status: "valid", source: "import", enrollable: true },
    });
    const noMail = `nomail-${setUp.domain}`;
    dns.set(noMail, "MX", []);
    const dead = await (await setUp.edit({ email: `dan@${noMail}` })).json<Edited>();
    expect(dead.email).toMatchObject({ status: "invalid", enrollable: false });
    const rows = await db()
      .forWorkspace(setUp.workspaceId)
      .select(contactEmails, { where: eq(contactEmails.contactId, setUp.contactId) });
    expect(rows.map((row) => row.address)).toEqual([`dan@${noMail}`]);
  });

  it("CR-163 a new name and time zone reach the sequence they are in; values set for it stay", async () => {
    const setUp = await person();
    const id = await enrolled(setUp, {
      first_name: "Daniel",
      name: "Daniel Okafor",
      company: "The Leaf",
    });
    await setUp.edit({ name: "Danielle Okafor", timeZone: "Europe/Berlin" });
    const [row] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(enrollments, { where: eq(enrollments.id, id) });
    expect(row).toMatchObject({
      name: "Danielle Okafor",
      timeZone: "Europe/Berlin",
      values: {
        data: { first_name: "Danielle", name: "Danielle Okafor", company: "The Leaf" },
        ai: { opener: "Hello" },
      },
    });
    const moved = await setUp.edit({ email: `dan@${setUp.domain}` });
    expect(moved.status).toBe(409);
    expect(await codeOf(moved)).toBe("contacts.being_emailed");
  });

  it("CR-163 a new address is no way round an opt-out, but corrects one that bounced", async () => {
    const left = await person();
    await suppressed(left.email, "unsubscribed", left.workspaceId);
    expect(await codeOf(await left.edit({ email: `new@${left.domain}` }))).toBe(
      "suppression.suppressed",
    );
    const bounced = await person();
    await suppressed(bounced.email, "bounced", bounced.workspaceId);
    expect((await bounced.edit({ email: `new@${bounced.domain}` })).status).toBe(200);
    await suppressed(`gone@${bounced.domain}`, "unsubscribed", bounced.workspaceId);
    expect(await codeOf(await bounced.edit({ email: `gone@${bounced.domain}` }))).toBe(
      "suppression.suppressed",
    );
  });

  it("CR-163 refuses an address taken or malformed, a closed contact's, and an unknown contact", async () => {
    const setUp = await person();
    const taken = `priya@${setUp.domain}`;
    await knownPerson(setUp.workspaceId, setUp.companyId, { name: "Priya Shah", email: taken });
    expect(await codeOf(await setUp.edit({ email: taken }))).toBe("contacts.address_taken");
    expect(await codeOf(await setUp.edit({ email: "not an address" }))).toBe(
      "contacts.invalid_address",
    );
    expect((await setUp.edit({ timeZone: "Mars/Base" })).status).toBe(400);
    expect((await setUp.edit({})).status).toBe(400);
    const other = await person();
    const path = `/v1/contacts/${other.contactId}`;
    expect((await send("PATCH", path, setUp.as, { title: "CFO" })).status).toBe(404);
    const database = db();
    await database.batch([
      database
        .forWorkspace(setUp.workspaceId)
        .update(contacts, { status: "closed" }, eq(contacts.id, setUp.contactId)),
    ]);
    expect(await codeOf(await setUp.edit({ email: `new@${setUp.domain}` }))).toBe(
      "contacts.closed",
    );
  });

  it("CL-SEC-01 needs campaigns.launch", async () => {
    const setUp = await person();
    const refused = await send(
      "PATCH",
      `/v1/contacts/${setUp.contactId}`,
      {
        ...setUp.as,
        deny: "campaigns.launch",
      },
      { title: "CFO" },
    );
    expect(refused.status).toBe(403);
  });
});
