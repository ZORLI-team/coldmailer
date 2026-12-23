// T-033: header rules run before any model call (AC-F027-1), in the Workers
// pool from a message read through the mailbox's coordinator: a bounce never
// reaches a model, an automatic reply stays one (or an absence notice that
// pauses the contact), and mail to the unsubscribe address is suppressed.
import { autoReply, newMessage, postfixBounce } from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { isSuppressed } from "../suppression/index.ts";
import {
  connectedSmtp,
  db,
  eventsOfType,
  later,
  modelCalls,
  provisionedWorkspace,
  replyTo,
  runHandlers,
  sendCold,
  server,
  servers,
  triageRows,
  useTriage,
} from "./fixtures/triage.ts";

useTriage();

const TRIAGE_EVENTS = ["triage.completed", "triage.needs_review"];

function answer(overrides: Record<string, unknown>) {
  return {
    intent: "interested",
    confidence: 0.93,
    summary: "",
    questions: [],
    proposed_times: [],
    return_date: null,
    referral: null,
    follow_up_date: null,
    language: "en",
    ...overrides,
  };
}

describe("header rules before any model call", () => {
  it("AC-F027-1 a bounce is labelled by its report and never reaches a model", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(
      mailbox.address,
      postfixBounce({
        mailbox: mailbox.me,
        original: { messageId: cold.rfcMessageId, to: cold.to, subject: cold.subject, at: later() },
        at: later(),
      }).raw,
    );
    await mailbox.read();
    await runHandlers(workspaceId, ["message.stored"]);
    expect(modelCalls()).toEqual([]);
    const [row] = await triageRows(workspaceId);
    expect(row).toMatchObject({
      intent: "bounce",
      source: "rules",
      actions: [],
      promptVersion: null,
    });
    const [event] = await eventsOfType(workspaceId, TRIAGE_EVENTS);
    expect(event?.payload).toMatchObject({ intent: "bounce", source: "rules", reply: "none" });
  });

  it("AC-F027-1 an automatic reply stays an automatic reply, whatever the model says", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const auto = autoReply({
      from: cold.to,
      to: mailbox.me,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Your ticket has been received. Pricing questions? We are interested in hearing more!",
      at: later(),
    });
    await servers.deliver(mailbox.address, auto.raw);
    await mailbox.read();
    server.reply({ content: answer({ intent: "interested" }) });
    await runHandlers(workspaceId, ["message.stored"]);
    expect(modelCalls()[0]?.prompt).toContain("Its headers say a program sent it");
    const [row] = await triageRows(workspaceId);
    expect(row).toMatchObject({ intent: "auto_reply", source: "rules", actions: [] });
  });

  it("AC-F027-1 AC-F027-4 an absence notice pauses the contact until the day after its return date", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(
      mailbox.address,
      autoReply({
        from: cold.to,
        to: mailbox.me,
        subject: cold.subject,
        inReplyTo: cold.rfcMessageId,
        text: "I am out of the office until 3 December.",
        at: later(),
      }).raw,
    );
    await mailbox.read();
    server.reply({ content: answer({ intent: "out_of_office", return_date: "2026-12-03" }) });
    await runHandlers(workspaceId, ["message.stored"]);
    const [event] = await eventsOfType(workspaceId, TRIAGE_EVENTS);
    expect(event?.payload).toMatchObject({
      intent: "out_of_office",
      source: "rules",
      actions: ["pause_contact"],
      resumeOn: "2026-12-04",
      reply: "none",
    });
  });

  it("AC-F027-1 AC-F027-4 mail to the unsubscribe address is suppressed without a model call", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    // A mail client's List-Unsubscribe mailto: subject "unsubscribe", no text.
    await replyTo(mailbox, { ...cold, subject: "unsubscribe" }, "");
    await runHandlers(workspaceId, ["message.stored"]);
    expect(modelCalls()).toEqual([]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
    const [row] = await triageRows(workspaceId);
    expect(row).toMatchObject({ intent: "unsubscribe", source: "rules" });
  });

  it("CR-139 an unsubscribe sent from another address also suppresses the address we mailed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const alias = { name: "Priya Shah", address: "priya.forwarded@elsewhere.example" };
    await replyTo(mailbox, { ...cold, subject: "unsubscribe" }, "", { from: alias });
    await runHandlers(workspaceId, ["message.stored"]);
    expect(await isSuppressed(db(), alias.address)).toBe(true);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
  });

  it("CR-166 an unsubscribe with no reply headers, sent from another address, suppresses the address we mailed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const alias = { name: "Priya Shah", address: "priya.other@elsewhere.example" };
    const mail = newMessage({
      from: alias,
      to: mailbox.me,
      subject: `unsubscribe ${cold.messageId}`,
      text: "",
      at: later(),
    });
    await servers.deliver(mailbox.address, mail.raw);
    await mailbox.read();
    await runHandlers(workspaceId, ["message.stored"]);
    expect(modelCalls()).toEqual([]);
    expect(await isSuppressed(db(), alias.address)).toBe(true);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
  });
});
