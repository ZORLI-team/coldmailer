// T-030: what stops a send before the provider is asked (docs/REFERENCE.md,
// Onboarding order): the mailbox, its domain, suppression, the template and
// the first-email lint, and the mailbox's pacing. Local D1 and the fake
// SMTP and IMAP servers; nothing blocked is stored or sent.
import { FIRST_EMAIL_MAX_WORDS, SEND_SPACING_MAX_SECONDS } from "@ce/core/constants";
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { MS_PER_SECOND } from "../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import { createSettings, createSettingsRegistry } from "../../platform/settings/index.ts";
import { sendingDomainsSection } from "../domains/index.ts";
import { suppressAddress } from "../suppression/index.ts";
import {
  clock,
  coldEmail,
  messageRows,
  provisionedWorkspace,
  sendContext,
  sendEvents,
  servers,
  smtpMailbox,
  useSend,
  type TestMailbox,
} from "./fixtures/send.ts";
import { parseAllowlist } from "./allowlist.ts";
import { send } from "./send.ts";
import { sendingSection } from "./settings.ts";

useSend();

const quiet = () => createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** Sets a workspace settings section as its admin would. */
async function setSection(
  workspaceId: TestMailbox["workspaceId"],
  section: typeof sendingSection | typeof sendingDomainsSection,
  value: Record<string, unknown>,
) {
  const settings = createSettings({
    runtime: sendContext().runtime,
    cache: {
      read: () => Promise.resolve(undefined),
      write: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    },
    logger: quiet(),
    sections: createSettingsRegistry().define(sendingSection).define(sendingDomainsSection),
  });
  await settings
    .forWorkspace(workspaceId)
    .update(
      section.key,
      { value: { ...section.defaults, ...value }, version: 0 },
      { actor: "usr_admin", correlationId: newId("cor") },
    );
}

/** The send was blocked for `reason`: nothing stored, nothing submitted, `send.blocked` emitted. */
async function expectBlocked(mailbox: TestMailbox, outcome: unknown, reason: string) {
  expect(outcome).toMatchObject({ outcome: "blocked", reason });
  expect(await messageRows(mailbox.workspaceId)).toEqual([]);
  expect(servers.submissions(mailbox.address)).toEqual([]);
  const events = await sendEvents(mailbox.workspaceId);
  expect(events.map((event) => event.type)).toEqual(["send.blocked"]);
  expect(events[0]?.payload).toMatchObject({ reason, mailboxId: mailbox.mailboxId });
}

describe("the checks before a send", () => {
  it("T-030 a mailbox that is not usable blocks the send (archived workspace)", async () => {
    const { workspaceId, archive } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    await archive();
    await expectBlocked(mailbox, await send(sendContext(), coldEmail(mailbox)), "mailbox_unusable");
  });

  it("AC-F022-1 AC-F022-2 a domain not added, or failing its checks, blocks every send from it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const missing = await smtpMailbox(workspaceId, { domainStatus: null });
    await expectBlocked(missing, await send(sendContext(), coldEmail(missing)), "domain_not_added");
    const other = await provisionedWorkspace();
    const failing = await smtpMailbox(other.workspaceId, { domainStatus: "failing" });
    await expectBlocked(failing, await send(sendContext(), coldEmail(failing)), "domain_failing");
  });

  it("AC-F022-3 cold email is never sent from the main domain", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    await setSection(workspaceId, sendingDomainsSection, { mainDomain: mailbox.domain });
    await expectBlocked(mailbox, await send(sendContext(), coldEmail(mailbox)), "main_domain");
  });

  it("AC-F023-3 a suppressed recipient is never sent to, from any workspace", async () => {
    const elsewhere = await provisionedWorkspace();
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    await suppressAddress(
      { runtime: sendContext().runtime, logger: quiet() },
      {
        workspaceId: elsewhere.workspaceId,
        address: message.to[0]?.address ?? "",
        reason: "unsubscribed",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    const outcome = await send(sendContext(), message);
    await expectBlocked(mailbox, outcome, "suppressed");
    expect(outcome).toMatchObject({ code: "suppression.suppressed" });
  });
});

describe("templates and the first-email lint", () => {
  it("AC-F024-2 a required slot left empty blocks the send, naming the slot", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox, {
      values: { data: { company: "Northwind", first_name: "" }, ai: {} },
    });
    const outcome = await send(sendContext(), message);
    await expectBlocked(mailbox, outcome, "slot_empty");
    expect(outcome).toMatchObject({
      code: "template.slot_empty",
      details: { slots: ["first_name", "ai:opener"] },
    });
  });

  it("AC-F024-3 a first email over FIRST_EMAIL_MAX_WORDS words or with a link is blocked; a follow-up is not linted", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const long = Array.from({ length: FIRST_EMAIL_MAX_WORDS + 1 }, () => "word").join(" ");
    const tooLong = coldEmail(mailbox, {
      template: { kind: "inline", subject: "Hello", body: long },
    });
    const outcome = await send(sendContext(), tooLong);
    await expectBlocked(mailbox, outcome, "lint_failed");
    expect(outcome).toMatchObject({ details: { issues: ["too_many_words"] } });
    const linked = coldEmail(mailbox, {
      template: { kind: "inline", subject: "Hello", body: "Hi, see https://example.com/demo" },
    });
    expect(await send(sendContext(), linked)).toMatchObject({
      outcome: "blocked",
      reason: "lint_failed",
      details: { issues: ["too_many_links"] },
    });
    const followUp = {
      ...linked,
      idempotencyKey: `enr_test:${crypto.randomUUID()}:2`,
      firstEmail: false,
    };
    expect(await send(sendContext(), followUp)).toMatchObject({ outcome: "sent" });
  });

  it("CR-139 a link in the compliance footer does not fail the first-email lint", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const footer = {
      optOutLine: "Not for you? Unsubscribe at https://example.com/opt-out",
      postalAddress: "Brightside Ltd, 1 Example Street, London",
    };
    const footed = coldEmail(mailbox, {
      template: { kind: "inline", subject: "Hello", body: "Hi, a short note." },
      footer,
      signature: false,
    });
    expect(await send(sendContext(), footed)).toMatchObject({ outcome: "sent" });
  });

  it("CR-139 a server with a recipient allowlist mails only the addresses and domains on it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const staging = sendContext({
      recipientAllowlist: parseAllowlist(" qa@inbox.example , @tests.example "),
    });
    const to = (address: string) => coldEmail(mailbox, { to: [{ address, name: "Priya Shah" }] });
    const outcome = await send(staging, to("priya@northwind.example"));
    await expectBlocked(mailbox, outcome, "recipient_not_allowed");
    expect(outcome).toMatchObject({ code: "send.recipient_not_allowed" });
    expect(await send(staging, to("QA@inbox.example"))).toMatchObject({ outcome: "sent" });
    expect(await send(staging, to("dev@eu.tests.example"))).toMatchObject({ outcome: "deferred" });
    expect(parseAllowlist(undefined)).toBeNull();
    expect(parseAllowlist("  ")).toBeNull();
  });

  it("CR-156 an allowlist that is set but names no one mails no one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const staging = sendContext({ recipientAllowlist: parseAllowlist(" , ") });
    const outcome = await send(staging, coldEmail(mailbox));
    await expectBlocked(mailbox, outcome, "recipient_not_allowed");
  });

  it("AC-F024-3 the workspace's own lint limits apply, from its sending settings", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    await setSection(workspaceId, sendingSection, { firstEmailMaxWords: 5 });
    const outcome = await send(sendContext(), coldEmail(mailbox));
    expect(outcome).toMatchObject({
      outcome: "blocked",
      reason: "lint_failed",
      details: { maxWords: 5 },
    });
  });
});

describe("pacing through the mailbox's coordinator", () => {
  it("AC-F021-2 the next send waits for its slot, then goes under the same key", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    expect(await send(sendContext(), coldEmail(mailbox))).toMatchObject({ outcome: "sent" });
    const second = coldEmail(mailbox);
    const waiting = await send(sendContext(), second);
    expect(waiting).toMatchObject({ outcome: "deferred", reason: "slot" });
    if (waiting.outcome !== "deferred") throw new Error("expected a deferral");
    expect(waiting.retryAt).toBeGreaterThan(clock.now());
    expect(waiting.retryAt).toBeLessThanOrEqual(
      clock.now() + SEND_SPACING_MAX_SECONDS * MS_PER_SECOND,
    );
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    clock.set(waiting.retryAt);
    expect(await send(sendContext(), second)).toMatchObject({ outcome: "sent" });
    expect(servers.submissions(mailbox.address)).toHaveLength(2);
  });

  it("AC-F021-3 a mailbox paused by its bounce rate blocks sends until it is resumed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const first = coldEmail(mailbox);
    await send(sendContext(), first);
    const stub = coordinatorFor(env.MAILBOX_COORDINATOR, mailbox.mailboxId);
    await stub.recordBounce({
      mailboxId: mailbox.mailboxId,
      workspaceId,
      key: first.idempotencyKey,
      policy: { bouncePauseMin: 1 },
      correlationId: newId("cor"),
    });
    clock.advance(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
    const outcome = await send(sendContext(), coldEmail(mailbox));
    expect(outcome).toMatchObject({ outcome: "blocked", reason: "mailbox_paused" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });
});
