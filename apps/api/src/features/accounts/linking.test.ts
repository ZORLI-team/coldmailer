// CR-124: same domain, same company. The first thread with a business
// address makes its company from the domain (personal mail domains never
// group), new people there become contacts, a later thread with anyone at
// the domain opens on the company, a reply that copies in or names a
// colleague records who introduced them, and what we write becomes
// commitments. Against local D1 and R2 and the fake mail servers.
import type { Id } from "@ce/core/ids";
import {
  accountCommitments,
  accountRelationships,
  asc,
  companies,
  contacts,
  eq,
  suppressions,
} from "@ce/db";
import { gmailReply } from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { servers } from "../send/fixtures/send.ts";
import { addressHashOf } from "../suppression/index.ts";
import {
  clock,
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  threadsOf,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";

useAccounts();

function company() {
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  return {
    domain,
    raj: { name: "Raj Patel", address: `raj@${domain}` },
    ana: { name: "Ana Lee", address: `ana@${domain}` },
    kim: { name: "Kim Ito", address: `kim@${domain}` },
  };
}

async function workspace() {
  const { workspaceId } = await provisionedWorkspace();
  return {
    workspaceId,
    mailbox: await connectedSmtp(workspaceId),
    rows: db().forWorkspace(workspaceId),
  };
}

describe("same domain, same company", () => {
  it("CR-124 the first email to a business address makes the company from its domain and the person a contact", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const acme = company();
    await writeTo(mailbox, acme.raj, "Hi Raj,\n\nWorth a short call next week?");
    const [firm] = await rows.select(companies, { where: eq(companies.domain, acme.domain) });
    expect(firm).toMatchObject({ source: "mail", status: "new", addedBy: "system" });
    expect(firm?.name).toMatch(/^Acme [0-9a-f]{8}$/i);
    const people = await rows.select(contacts, { where: eq(contacts.companyId, firm?.id ?? "") });
    expect(people.map((person) => [person.email, person.name])).toEqual([
      [acme.raj.address, "Raj Patel"],
    ]);
    const [thread] = await threadsOf(workspaceId);
    expect(thread).toMatchObject({ companyId: firm?.id, contactId: people[0]?.id });
  });

  it("CR-124 a new address at the company's domain opens its thread on the company, whoever writes first", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const acme = company();
    await writeTo(mailbox, acme.raj, "Hi Raj,\n\nWorth a short call?");
    await writeTo(mailbox, acme.ana, "Hi Ana,\n\nRaj suggested I write.", "Introduction");
    clock.advance(60_000);
    const cold = gmailReply({
      from: acme.kim,
      to: mailbox.me,
      subject: "Your product",
      inReplyTo: "<not-ours@elsewhere.example>",
      text: "Hello, I heard about you from a colleague.",
      at: clock.now(),
    });
    await servers.deliver(mailbox.address, cold.raw);
    await mailbox.read();
    await settle(workspaceId);
    const [firm] = await rows.select(companies, { where: eq(companies.domain, acme.domain) });
    const all = await threadsOf(workspaceId);
    expect(all).toHaveLength(3);
    expect(all.map((thread) => thread.companyId)).toEqual([firm?.id, firm?.id, firm?.id]);
    const people = await rows.select(contacts, {
      where: eq(contacts.companyId, firm?.id ?? ""),
      orderBy: [asc(contacts.email)],
    });
    expect(people.map((person) => person.email)).toEqual([
      acme.ana.address,
      acme.kim.address,
      acme.raj.address,
    ]);
    expect(all.every((thread) => thread.contactId !== null)).toBe(true);
  });

  it("CR-124 personal mail domains are never grouped into a company", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const person = { name: "Lee", address: `lee.${crypto.randomUUID().slice(0, 6)}@gmail.com` };
    await writeTo(mailbox, person, "Hi Lee,\n\nWorth a look?");
    expect(await rows.select(companies, { where: eq(companies.domain, "gmail.com") })).toEqual([]);
    const [thread] = await threadsOf(workspaceId);
    expect(thread).toMatchObject({ companyId: null, contactId: null });
  });

  it("CR-124 a reply that copies in or names a colleague records who introduced them", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const acme = company();
    const sent = await writeTo(mailbox, acme.raj, "Hi Raj,\n\nWorth a short call?");
    await replyFrom(
      mailbox,
      sent,
      acme.raj,
      `Copying Ana, our CEO, who decides. For billing please contact ${acme.kim.address}.`,
      [acme.ana],
    );
    await settle(workspaceId);
    const people = new Map(
      (await rows.select(contacts)).map((person) => [person.id, person.email]),
    );
    const links = await rows.select(accountRelationships);
    expect(
      links
        .map((link) => [people.get(link.contactId), link.kind, people.get(link.relatedContactId)])
        .sort(),
    ).toEqual([
      [acme.ana.address, "introduced_by", acme.raj.address],
      [acme.kim.address, "introduced_by", acme.raj.address],
    ]);
    expect(links.every((link) => link.mailboxId === mailbox.mailboxId)).toBe(true);
    // Read again: nothing is recorded twice.
    await settle(workspaceId);
    expect(await rows.select(accountRelationships)).toHaveLength(2);
  });

  it("CR-124 prices, terms and promises in what we send become commitments to the person", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const acme = company();
    const sent = await writeTo(
      mailbox,
      acme.raj,
      "Hi Raj,\n\nThe Team plan is $49 per user per month, with a 14-day free trial. We'll include onboarding.\n\nWorth a call?",
    );
    const found = await rows.select(accountCommitments, {
      orderBy: [asc(accountCommitments.kind)],
    });
    const [raj] = await rows.select(contacts, { where: eq(contacts.email, acme.raj.address) });
    const [thread] = await threadsOf(workspaceId);
    expect(found.map((row) => [row.kind, row.value])).toEqual([
      ["price", { type: "price", currency: "USD", amount: 49, period: "user/month" }],
      ["promise", null],
      ["term", { type: "term", term: "trial_days", amount: 14 }],
    ]);
    expect(found[0]).toMatchObject({
      companyId: thread?.companyId,
      contactId: raj?.id,
      toAddress: acme.raj.address,
      threadId: thread?.id,
      messageId: sent.messageId,
      mailboxId: mailbox.mailboxId,
      source: "extracted",
      text: "The Team plan is $49 per user per month, with a 14-day free trial.",
    });
  });

  it("CR-186 a reply written in the thread is read too, and is its latest message", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const acme = company();
    const after = await writeTo(mailbox, acme.raj, "Hi Raj,\n\nWorth a short call?");
    const [opened] = await threadsOf(workspaceId);
    const threadId = opened?.id as Id<"thr">;
    clock.advance(60_000);
    const text = "We can do $39 per user per month.";
    const { messageId } = await writeTo(mailbox, acme.raj, text, `Re: ${after.subject}`, {
      threadId,
      after,
    });
    expect(await rows.select(accountCommitments)).toMatchObject([
      { kind: "price", threadId, messageId, toAddress: acme.raj.address },
    ]);
    const [thread, ...others] = await threadsOf(workspaceId);
    expect(others).toEqual([]);
    expect(thread?.lastMessageAt).toBeGreaterThan(opened?.lastMessageAt ?? 0);
  });

  it("CR-223 someone deleted from the instance is not made a contact again when a colleague copies them in", async () => {
    const { workspaceId, mailbox, rows } = await workspace();
    const acme = company();
    const sent = await writeTo(mailbox, acme.raj, "Hi Raj,\n\nWorth a short call?");
    const data = db();
    await data.batch([
      data.forInstance().insert(suppressions, {
        addressHash: await addressHashOf(acme.ana.address),
        reason: "deleted",
        sourceWorkspaceId: workspaceId,
        suppressedAt: clock.now(),
      }),
    ]);
    await replyFrom(mailbox, sent, acme.raj, "Copying in my colleagues.", [acme.ana, acme.kim]);
    await settle(workspaceId);
    const people = await rows.select(contacts);
    expect(people.map((person) => person.email).sort()).toEqual([
      acme.kim.address,
      acme.raj.address,
    ]);
  });
});
