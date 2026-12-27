// CR-171: Review says which check decided an address's status, so nobody
// takes an imported address for one whose mailbox was checked.
import { contactEmails, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { dns, useContacts } from "../contacts/fixtures/contacts.ts";
import {
  db,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useContacts();
useRecordedWorkflows();

describe("an address in Review", () => {
  it("CR-171 the queue and the item say which check decided the address's status", async () => {
    const setUp = await waitingAngle();
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(
          contactEmails,
          { source: "import", reason: "imported" },
          eq(contactEmails.contactId, setUp.contactId),
        ),
    ]);
    const email = { status: "valid", source: "import", reason: "imported" };
    const queue = await send("GET", "/v1/review", setUp.as);
    expect(await queue.json()).toMatchObject({ items: [{ email }] });
    const item = await send("GET", `/v1/review/${setUp.contactId}`, setUp.as);
    expect(await item.json()).toMatchObject({ contact: { email } });
  });

  it("CR-172 someone without an address waits in Review and cannot be approved until one is added", async () => {
    const setUp = await waitingAngle({ email: null });
    const queue = await send("GET", "/v1/review", setUp.as);
    expect(await queue.json()).toMatchObject({ items: [{ email: null }] });
    const body = {
      runId: setUp.runId,
      sequenceId: await sequenceFor(setUp.as),
      mailboxId: await mailboxFor(setUp.as),
    };
    const approve = () => send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, body);
    const refused = await approve();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "review.not_enrollable" } });
    dns.set("northwind.example", "MX", ["10 mx.northwind.example."]);
    const saved = await send("PATCH", `/v1/contacts/${setUp.contactId}`, setUp.as, {
      email: "daniel@northwind.example",
    });
    expect(saved.status).toBe(200);
    expect((await approve()).status).toBe(200);
  });

  const refusalIn = async (setUp: Awaited<ReturnType<typeof waitingAngle>>) => {
    const item = await send("GET", `/v1/review/${setUp.contactId}`, setUp.as);
    return (await item.json<{ contact: { refusal: string | null } }>()).contact.refusal;
  };
  const changeAddress = async (
    setUp: Awaited<ReturnType<typeof waitingAngle>>,
    fields: Partial<typeof contactEmails.$inferInsert>,
  ) => {
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(contactEmails, fields, eq(contactEmails.contactId, setUp.contactId)),
    ]);
  };

  it.each([
    ["not_checked", { email: null }],
    ["invalid", { emailStatus: "invalid" }],
    ["risky", { emailStatus: "risky" }],
  ] as const)(
    "CR-240 the item says an address is refused as %s, as approving it does",
    async (reason, facts) => {
      const setUp = await waitingAngle(facts);
      expect(await refusalIn(setUp)).toBe(reason);
      const refused = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
        runId: setUp.runId,
        sequenceId: await sequenceFor(setUp.as),
        mailboxId: await mailboxFor(setUp.as),
      });
      expect(await refused.json()).toMatchObject({
        error: { code: "review.not_enrollable", details: { reason } },
      });
    },
  );

  it("CR-240 an address that may be enrolled, or is due for a new check, is not refused beforehand", async () => {
    const valid = await waitingAngle();
    expect(await refusalIn(valid)).toBeNull();
    const old = await waitingAngle({ emailStatus: "invalid" });
    await changeAddress(old, { checkedAt: 0 });
    expect(await refusalIn(old)).toBeNull();
  });

  it("CR-240 a free mail address is refused until the workspace allows those", async () => {
    const setUp = await waitingAngle();
    await changeAddress(setUp, {
      checks: { syntax: true, mx: "found", pattern: "none", freeMail: true, verifier: null },
    });
    expect(await refusalIn(setUp)).toBe("free_mail");
    const saved = await send("PUT", "/v1/settings/contact_finding", setUp.as, {
      value: { acceptRisky: false, allowFreeMail: true },
      version: 0,
    });
    expect(saved.status).toBe(200);
    expect(await refusalIn(setUp)).toBeNull();
  });
});
