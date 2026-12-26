// CR-164: company and mailbox merge tags in a sequence's email, its footer
// and the mailbox's signature, on local D1 with the fake mail servers; an
// email that needs a tag nobody has filled waits instead of going out.
import { SEQUENCE_BLOCKED_RETRY_HOURS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { eq, mailboxSenderDetails, settings, signatures } from "@ce/db";
import { describe, expect, it } from "vitest";
import { ownerKeyOf } from "../send/library.ts";
import {
  check,
  clock,
  db,
  enrolled,
  enrollmentNow,
  moveToMonday,
  provisionedWorkspace,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "../sequences/fixtures/sequences.ts";
import { missingMergeTags } from "./missing.ts";
import { companyDetailsSection } from "./settings.ts";

useSend();

const COMPANY = {
  name: "Brightside",
  email: "hello@brightside.example",
  phone: "",
  website: "https://brightside.example",
  tags: [{ name: "slogan", value: "Bills, done" }],
};
const FOOTER = {
  postalAddress: "{{our_company}}, 1 Example Street, London",
  optOutLine: "Rather not hear from me? {{unsubscribe_link}}",
};
const STEP = {
  delayDays: 0,
  subject: "{{company}} and {{our_company}}",
  body: "Hi {{first_name}},\n\nI am {{sender_title}} at {{our_company}}. {{our_slogan}}.",
};

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId, [STEP]);
  const workspace = db().forWorkspace(workspaceId);
  const row = await enrolled(mailbox, sequenceId);
  await workspace.update(settings, { value: FOOTER }, eq(settings.section, "compliance_footer"));
  const company = (value: typeof COMPANY) =>
    workspace.insert(settings, { section: companyDetailsSection.key, value, updatedBy: null });
  const sender = (title: string) =>
    workspace.insert(mailboxSenderDetails, {
      mailboxId: mailbox.mailboxId,
      name: "Sam Rivera",
      title,
      phone: null,
      bookingLink: null,
      tags: [],
      updatedBy: "usr_owner",
    });
  const sign = (text: string) =>
    workspace.insert(signatures, {
      id: newId("sig"),
      ownerKey: ownerKeyOf(mailbox.mailboxId, null),
      mailboxId: mailbox.mailboxId,
      userId: null,
      text,
    });
  return { workspace, mailbox, row, company, sender, sign };
}

function lastSent(address: string) {
  const raw = servers.submissions(address).at(-1)?.raw ?? "";
  const split = raw.indexOf("\r\n\r\n");
  const bytes = atob(raw.slice(split + 4).replace(/\s/g, ""));
  const text = new TextDecoder().decode(Uint8Array.from(bytes, (char) => char.charCodeAt(0)));
  return { headers: raw.slice(0, split), text };
}

describe("merge tags in an email", () => {
  it("CR-164 the company's and the mailbox's fill the subject, body, footer and signature", async () => {
    const { mailbox, row, company, sender, sign } = await setUp();
    await company(COMPANY);
    await sender("Founder");
    await sign("{{sender_name}}, {{sender_title}}\nTel: {{sender_phone?}}\n{{our_website}}");
    moveToMonday(9);
    await check(row);
    const { headers, text } = lastSent(mailbox.address);
    expect(headers).toContain("Subject: Northwind and Brightside");
    expect(text).toContain("I am Founder at Brightside. Bills, done.");
    expect(text).toContain("Brightside, 1 Example Street, London");
    // A line with only empty optional tags is left out, label and all.
    expect(text).toContain("Sam Rivera, Founder\nhttps://brightside.example");
    expect(text).not.toContain("Tel:");
    expect(text).not.toContain("{{");
    // The link in the footer is the one in the List-Unsubscribe header.
    const link = /Rather not hear from me\? (\S+)/.exec(text)?.[1];
    expect(link).toMatch(/^https:\/\/\S+\/u\/\S+$/);
    expect(headers.replace(/\r\n\s/g, "")).toContain(link);
  });

  it("CR-164 an email whose tag has no value waits, and goes once it is filled", async () => {
    const { mailbox, row, company, sender } = await setUp();
    await company(COMPANY);
    moveToMonday(9);
    expect(await check(row)).toMatchObject({ done: false });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
    });
    await sender("Founder");
    clock.advance(SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR);
    await check(row, 2);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });

  it("CR-164 says which tags are missing, the company's once and each mailbox's by mailbox", async () => {
    const { workspace, mailbox, company, sender, sign } = await setUp();
    const missing = () =>
      missingMergeTags(workspace, {
        mailboxIds: [mailbox.mailboxId],
        emails: [STEP.subject, STEP.body],
        footer: FOOTER,
      });
    await sign("{{sender_booking_link}}");
    expect(await missing()).toEqual([
      { mailboxId: null, tags: ["our_company", "our_slogan"] },
      { mailboxId: mailbox.mailboxId, tags: ["sender_title", "sender_booking_link"] },
    ]);
    await company(COMPANY);
    await sender("Founder");
    expect(await missing()).toEqual([
      { mailboxId: mailbox.mailboxId, tags: ["sender_booking_link"] },
    ]);
  });
});
