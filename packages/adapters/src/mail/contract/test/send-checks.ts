/**
 * Contract checks for sending: the headers a message leaves with, replies in
 * their thread (AC-F019-1), the copy in Sent (AC-F020-3), our own sends read
 * back as sent, header injection refused, and encryption only (AC-F020-1).
 */
import { expect } from "vitest";
import { changeBatchSchema, sendReceiptSchema } from "../types.ts";
import type { ContractCheck } from "./check.ts";
import {
  inboundMessage,
  messageIdsOf,
  outgoingMail,
  PROSPECT,
  readMessage,
  withMessageId,
} from "./messages.ts";

export const SEND_CHECKS: readonly ContractCheck[] = [
  {
    id: "send",
    title: "sends a new message with its Message-ID, addresses, subject and unsubscribe headers",
    async run({ adapter, address, submitted }) {
      const mail = outgoingMail(address);
      const receipt = sendReceiptSchema.parse(await adapter.send(mail));
      expect(receipt.messageId).toBe(mail.messageId);
      const [raw, ...rest] = await withMessageId(await submitted(), mail.messageId);
      expect(rest).toEqual([]);
      expect(raw).toBeDefined();
      const sent = await readMessage(raw ?? "");
      expect(sent.from).toBe(address);
      expect(sent.to).toEqual([PROSPECT]);
      expect(sent.subject).toBe(mail.subject);
      expect(sent.header("List-Unsubscribe")).toBe(mail.headers["List-Unsubscribe"]);
      expect(sent.header("List-Unsubscribe-Post")).toBe("List-Unsubscribe=One-Click");
      expect(sent.text?.replace(/\r\n/g, "\n").trim()).toBe(mail.text.replace(/\r\n/g, "\n"));
    },
  },
  {
    id: "reply-in-thread",
    title: "a reply carries In-Reply-To and References and stays in the provider's thread",
    async run({ adapter, address, deliver, submitted, threadOf }, harness) {
      const cursor = await adapter.currentPosition();
      const first = await adapter.send(outgoingMail(address));
      const theirs = inboundMessage({
        to: address,
        subject: "Re: A question about your onboarding",
        inReplyTo: first.messageId,
        references: [first.messageId],
      });
      await deliver(theirs.raw);
      const batch = changeBatchSchema.parse(await adapter.readChanges(cursor, { limit: 50 }));
      if (batch.kind !== "changes") throw new Error("The adapter answered an expired cursor.");
      const inbound = batch.messages.find((message) => message.folder === "inbox");
      expect(inbound).toBeDefined();

      const references = [first.messageId, theirs.messageId];
      const reply = outgoingMail(address, {
        subject: "Re: A question about your onboarding",
        inReplyTo: theirs.messageId,
        references,
        providerThreadId: harness.providerThreads ? (inbound?.providerThreadId ?? null) : null,
      });
      const receipt = sendReceiptSchema.parse(await adapter.send(reply));
      const [raw] = await withMessageId(await submitted(), reply.messageId);
      const sent = await readMessage(raw ?? "");
      expect(sent.inReplyTo).toBe(theirs.messageId);
      expect(sent.references).toEqual(references);
      if (harness.providerThreads) {
        expect(inbound?.providerThreadId).toBe(first.providerThreadId);
        expect(receipt.providerThreadId).toBe(first.providerThreadId);
        expect(await threadOf(reply.messageId)).toBe(first.providerThreadId);
      }
    },
  },
  {
    id: "sent-copy",
    title: "every sent message is in the Sent folder once, so the person's mail app shows it",
    async run({ adapter, address, sentFolder }) {
      const mails = [outgoingMail(address), outgoingMail(address, { html: "<p>Hello</p>" })];
      for (const mail of mails) await adapter.send(mail);
      const folder = await sentFolder();
      for (const mail of mails) expect(await withMessageId(folder, mail.messageId)).toHaveLength(1);
    },
  },
  {
    id: "own-sends",
    title: "our own sends read back, if at all, as sent and never as inbox mail",
    async run({ adapter, address }) {
      const cursor = await adapter.currentPosition();
      const mail = outgoingMail(address);
      await adapter.send(mail);
      const batch = changeBatchSchema.parse(await adapter.readChanges(cursor, { limit: 50 }));
      if (batch.kind !== "changes") throw new Error("The adapter answered an expired cursor.");
      const ids = await messageIdsOf(batch.messages);
      batch.messages.forEach((message, index) => {
        if (ids[index] === mail.messageId) expect(message.folder).toBe("sent");
      });
    },
  },
  {
    id: "header-injection",
    title: "refuses a header with a line break before contacting the provider",
    async run({ adapter, address, submitted }) {
      const bad = outgoingMail(address, { subject: "Hello\r\nBcc: someone@else.example" });
      await expect(adapter.send(bad)).rejects.toThrow();
      const extra = outgoingMail(address, { headers: { "X-Note": "a\nBcc: x@else.example" } });
      await expect(adapter.send(extra)).rejects.toThrow();
      expect(await submitted()).toEqual([]);
    },
  },
  {
    id: "encrypted",
    title: "talks to the provider only over encrypted connections",
    async run({ adapter, address, insecureConnections }) {
      await adapter.verify();
      const cursor = await adapter.currentPosition();
      await adapter.send(outgoingMail(address));
      await adapter.readChanges(cursor, { limit: 50 });
      expect(insecureConnections()).toBe(0);
    },
  },
];
