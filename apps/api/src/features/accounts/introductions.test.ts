// CR-128: introductions by name only. A reply from someone at the company
// that names a colleague without an address ("talk to Kim, our CFO") links
// them when one contact there has that name (case folded; a first name
// alone only when exactly one contact has it); otherwise the name is kept
// and linked once that person writes in, research finds them or an import
// adds them. Against local D1 and R2 and the fake mail servers; fake
// values only.
import { createEvent, getEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { accountIntroductions, accountRelationships, companies, contacts, eq } from "@ce/db";
import { gmailReply } from "@ce/testing/fixtures/mime";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { recordingQueues } from "../../events/fixtures/queues.ts";
import { runHandler } from "../../events/run-handler.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { saveImport } from "../import/store.ts";
import { servers } from "../send/fixtures/send.ts";
import {
  clock,
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";
import { introductionLinker } from "./handlers.ts";
import { namesIntroducedIn, personNamed } from "./introductions.ts";

useAccounts();

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

function company() {
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  return {
    domain,
    raj: { name: "Raj Patel", address: `raj@${domain}` },
    kim: { name: "Kim Ito", address: `kim@${domain}` },
    kimPark: { name: "Kim Park", address: `kim.park@${domain}` },
  };
}

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const acme = company();
  const rows = db().forWorkspace(workspaceId);
  const sent = await writeTo(mailbox, acme.raj, "Hi Raj,\n\nWorth a short call?");
  const [firm] = await rows.select(companies, { where: eq(companies.domain, acme.domain) });
  const companyId = (firm?.id ?? "") as Id<"co">;
  return { workspaceId, mailbox, acme, rows, sent, companyId };
}

/** Who introduced whom, by address. */
async function introductions(workspaceId: Id<"ws">) {
  const rows = db().forWorkspace(workspaceId);
  const people = new Map((await rows.select(contacts)).map((each) => [each.id, each.email]));
  return (await rows.select(accountRelationships))
    .map((link) => [people.get(link.contactId), link.kind, people.get(link.relatedContactId)])
    .sort();
}

describe("introductions by name only", () => {
  it("CR-128 reads names after an introducing phrase, never a team, a day or a pronoun", () => {
    expect(
      namesIntroducedIn(
        "For pricing, talk to Kim Ito, our CFO. You could also reach out to Ana. Loop in Bo on Monday.",
      ),
    ).toEqual([
      { name: "Kim Ito", nameKey: "kim ito" },
      { name: "Ana", nameKey: "ana" },
      { name: "Bo", nameKey: "bo" },
    ]);
    expect(
      namesIntroducedIn(
        "Please contact Support or talk to Sales. Speak to me on Monday. Contact our team, or connect with them.",
      ),
    ).toEqual([]);
    expect(namesIntroducedIn("Talk to Kim Monday, she decides.")).toEqual([
      { name: "Kim", nameKey: "kim" },
    ]);
    expect(namesIntroducedIn("We talked to kim yesterday.")).toEqual([]);
  });

  it("CR-128 matches a full name, or a first name only when exactly one contact has it", () => {
    const people = [
      { id: "ct_1", name: "Kim Ito", firstName: "Kim" },
      { id: "ct_2", name: "KIM PARK", firstName: null },
      { id: "ct_3", name: "Ana Lee", firstName: null },
    ];
    expect(personNamed("kim ito", people)).toBe("ct_1");
    expect(personNamed("kim park", people)).toBe("ct_2");
    expect(personNamed("kim", people)).toBeNull();
    expect(personNamed("ana", people)).toBe("ct_3");
    expect(personNamed("ana lee-smith", people)).toBeNull();
    expect(personNamed("bo", people)).toBeNull();
  });

  it("CR-128 a reply that names a contact at the company links them, case folded", async () => {
    const { workspaceId, mailbox, acme, sent } = await setUp();
    // Her headers name her in capitals; the reply does not.
    await writeTo(mailbox, { ...acme.kim, name: "KIM ITO" }, "Hi Kim,\n\nA short call?", "Billing");
    await replyFrom(mailbox, sent, acme.raj, "For billing, please talk to Kim Ito, she decides.");
    await settle(workspaceId);
    expect(await introductions(workspaceId)).toEqual([
      [acme.kim.address, "introduced_by", acme.raj.address],
    ]);
    const [link] = await db().forWorkspace(workspaceId).select(accountRelationships);
    expect(link).toMatchObject({ mailboxId: mailbox.mailboxId, source: "extracted" });
  });

  it("CR-128 a first name two contacts share is kept, not guessed", async () => {
    const { workspaceId, mailbox, acme, rows, sent } = await setUp();
    await writeTo(mailbox, acme.kim, "Hi Kim,\n\nA short call?", "Billing");
    await writeTo(mailbox, acme.kimPark, "Hi Kim,\n\nA short call?", "Payments");
    await replyFrom(mailbox, sent, acme.raj, "Please talk to Kim about it.");
    await settle(workspaceId);
    expect(await introductions(workspaceId)).toEqual([]);
    expect((await rows.select(accountIntroductions)).map((row) => row.name)).toEqual(["Kim"]);
  });

  it("CR-128 a name no contact has is kept, and linked when that person writes in", async () => {
    const { workspaceId, mailbox, acme, rows, sent } = await setUp();
    await replyFrom(mailbox, sent, acme.raj, "You should speak with Kim Ito, our CFO.");
    await settle(workspaceId);
    const [kept] = await rows.select(accountIntroductions);
    expect(kept).toMatchObject({
      name: "Kim Ito",
      nameKey: "kim ito",
      mailboxId: mailbox.mailboxId,
    });
    expect(await introductions(workspaceId)).toEqual([]);

    clock.advance(60_000);
    const cold = gmailReply({
      from: acme.kim,
      to: mailbox.me,
      subject: "Raj said to write",
      inReplyTo: "<not-ours@elsewhere.example>",
      text: "Hello, Raj asked me to get in touch.",
      at: clock.now(),
    });
    await servers.deliver(mailbox.address, cold.raw);
    await mailbox.read();
    await settle(workspaceId);
    expect(await introductions(workspaceId)).toEqual([
      [acme.kim.address, "introduced_by", acme.raj.address],
    ]);
    expect(await rows.select(accountIntroductions)).toEqual([]);
  });

  it("CR-128 a kept name is linked when research finds that person", async () => {
    const { workspaceId, mailbox, acme, rows, sent, companyId } = await setUp();
    await replyFrom(mailbox, sent, acme.raj, "Loop in Kim, she runs finance.");
    await settle(workspaceId);
    expect(await rows.select(accountIntroductions)).toHaveLength(1);
    const data = db();
    await data.batch([
      data.forWorkspace(workspaceId).insert(contacts, {
        id: newId("ct"),
        companyId,
        email: acme.kim.address,
        name: "Kim Ito",
        firstName: "Kim",
        title: "CFO",
        timeZone: null,
        status: "new",
        importId: null,
        addedBy: "contact_finding",
      }),
    ]);
    const runtime = createEventRuntime(env, { producers: recordingQueues().producers });
    const event = createEvent(getEvent("research.completed", 1), {
      workspaceId,
      subject: `company:${companyId}`,
      actor: null,
      correlationId: newId("cor"),
      payload: {
        companyId,
        personaId: newId("prs"),
        personaVersion: 1,
        runId: newId("cor"),
        thin: false,
        thinReason: null,
        pagesRead: 2,
        evidence: 2,
      },
    });
    await runHandler(runtime, event, introductionLinker(), 1, logger);
    expect(await introductions(workspaceId)).toEqual([
      [acme.kim.address, "introduced_by", acme.raj.address],
    ]);
    expect(await rows.select(accountIntroductions)).toEqual([]);
  });

  it("CR-128 a kept name is linked when an import adds that person", async () => {
    const { workspaceId, mailbox, acme, rows, sent, companyId } = await setUp();
    await replyFrom(mailbox, sent, acme.raj, "Please contact Kim Ito for the paperwork.");
    await settle(workspaceId);
    await saveImport(
      { db: db(), newId, workspaceId, userId: "usr_owner", now: () => Date.now() },
      {
        companies: [],
        contacts: [
          {
            row: 1,
            domain: acme.domain,
            email: acme.kim.address,
            name: "Kim Ito",
            firstName: "Kim",
            title: null,
            timeZone: null,
            existingCompanyId: companyId,
          },
        ],
        skipped: [],
      },
      { source: "csv", fileName: "people.csv", mapping: null, rows: 1, byAgent: false },
    );
    expect(await introductions(workspaceId)).toEqual([
      [acme.kim.address, "introduced_by", acme.raj.address],
    ]);
    expect(await rows.select(accountIntroductions)).toEqual([]);
  });
});
