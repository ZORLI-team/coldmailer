/**
 * The inbox's API answers for jsdom tests (T-037): threads, counts, a thread
 * with its messages and triage label, drafts in each state, the mailboxes,
 * saved views and a live socket a test can drive. Shapes follow
 * apps/api/openapi.json.
 */
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { vi } from "vitest";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

/** A well-formed id with this prefix, numbered. */
export function id(prefix: string, n: number): string {
  return `${prefix}_01JD${String(n).padStart(22, "0")}`;
}

export const MAILBOX = id("mbx", 1);
export const PRIYA = id("thr", 1);
export const DANIEL = id("thr", 2);
export const DRAFT = id("drf", 1);
export const FIRST_EMAIL = id("msg", 1);
export const REPLY = id("msg", 2);
const NOW = Date.UTC(2026, 10, 5, 9, 42);

export function thread(overrides: Record<string, unknown> = {}) {
  return {
    id: PRIYA,
    mailboxId: MAILBOX,
    subject: "Chasing 40+ retainer invoices each month",
    participants: ["priya@copperleafdigital.example"],
    contactId: null,
    companyId: null,
    lastActivityAt: NOW,
    lastInboundAt: NOW,
    lastDirection: "inbound",
    messageCount: 2,
    intent: "interested",
    triageStatus: "completed",
    needsReply: true,
    assignedTo: null,
    reply: null,
    ...overrides,
  };
}

export const DANIEL_THREAD = thread({
  id: DANIEL,
  subject: "Reminders for 120+ retainers",
  participants: ["daniel@northwind.example"],
  lastActivityAt: NOW - 1000,
  intent: "question",
});

export const COUNTS = { all: 5, needs_reply: 4, needs_review: 0, interested: 1, question: 1 };

export function triage(overrides: Record<string, unknown> = {}) {
  return {
    messageId: REPLY,
    status: "completed",
    intent: "interested",
    confidence: 0.92,
    source: "agent",
    reviewReason: null,
    summary: "Asks whether it works with QuickBooks Online and offers a call next week.",
    questions: ["Does InvoiceBot work with QuickBooks Online?"],
    ...overrides,
  };
}

export function threadView(overrides: Record<string, unknown> = {}) {
  return {
    thread: thread(),
    messages: [
      {
        id: FIRST_EMAIL,
        direction: "outbound",
        from: "founder@example.com",
        to: ["priya@copperleafdigital.example"],
        cc: [],
        subject: "Chasing 40+ retainer invoices each month",
        sentAt: NOW - 3 * 24 * 60 * 60 * 1000,
        text: "Hi Priya,\n\nSaw that Copperleaf is hiring an accounts receivable assistant.\n\nFran",
      },
      {
        id: REPLY,
        direction: "inbound",
        from: "priya@copperleafdigital.example",
        to: ["founder@example.com"],
        cc: [],
        subject: "Re: Chasing 40+ retainer invoices each month",
        sentAt: NOW,
        text: "Hi Fran,\n\nThis is timely. Does InvoiceBot work with QuickBooks Online?\n\nPriya",
      },
    ],
    triage: triage(),
    ...overrides,
  };
}

export const DRAFT_BODY =
  "Hi Priya,\n\nYes, InvoiceBot works with QuickBooks Online.\n\nWould Tuesday suit you?";

export function draft(overrides: Record<string, unknown> = {}) {
  return {
    id: DRAFT,
    threadId: PRIYA,
    mailboxId: MAILBOX,
    messageId: REPLY,
    holding: false,
    nudge: false,
    intent: "interested",
    replyMode: "full",
    status: "needs_approval",
    statusReason: null,
    version: 1,
    failedChecks: [],
    body: DRAFT_BODY,
    details: {
      language: "en",
      nextStep: "A 15-minute call next week",
      questions: [],
      claims: [
        { text: "chasing retainer invoices takes two days", about: "prospect", sources: ["M2"] },
        { text: "stops each reminder when a client pays", about: "product", sources: ["F1"] },
      ],
      unanswerable: [],
      sources: { M2: REPLY, F1: id("ofr", 1) },
    },
    drafted: { version: 1, body: DRAFT_BODY },
    approval: null,
    canApprove: true,
    rewriting: null,
    updatedAt: NOW,
    ...overrides,
  };
}

export function approval(overrides: Record<string, unknown> = {}) {
  const approvedAt = Date.now();
  return {
    id: id("evt", 1),
    state: "pending",
    version: 1,
    draftedVersion: 1,
    edited: false,
    diff: [{ op: "same", text: DRAFT_BODY }],
    approvedBy: "u1",
    approvedAt,
    sendAt: approvedAt + UNDO_WINDOW_SECONDS * MS_PER_SECOND,
    undoneBy: null,
    undoneAt: null,
    sentAt: null,
    messageId: null,
    outcomeCode: null,
    ...overrides,
  };
}

export const LIST = `GET ${API}/v1/threads?view=all&filter=needs_reply`;
export const COUNT = `GET ${API}/v1/threads/counts?view=all`;
export const TICKET = `POST ${API}/v1/live/tickets`;
export const THREAD = `GET ${API}/v1/threads/${PRIYA}`;
export const THREAD_DRAFT = `GET ${API}/v1/drafts?threadId=${PRIYA}`;

/** The answers of a signed-in member's inbox with Priya's and Daniel's threads. */
export function inboxRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items: [thread(), DANIEL_THREAD], next: null, nextCursor: null }),
    [COUNT]: () => json(200, { counts: COUNTS }),
    [`GET ${API}/v1/mailboxes`]: () =>
      json(200, {
        items: [
          {
            id: MAILBOX,
            address: "founder@example.com",
            displayName: "Fran Founder",
            provider: "smtp",
            providerAppId: null,
            visibility: "shared",
            mine: true,
            status: "connected",
            connectedAt: NOW,
          },
        ],
      }),
    [`GET ${API}/v1/saved-views`]: () => json(200, { items: [] }),
    [TICKET]: () =>
      json(200, { ticket: "ticket-1", url: "/v1/live?ticket=ticket-1", expiresAt: NOW }),
    [THREAD]: () => json(200, threadView()),
    [THREAD_DRAFT]: () => json(200, { draft: draft() }),
    ...extra,
  };
}

/** A stand-in WebSocket: records each socket opened, and lets a test send or close. */
export class FakeSocket extends EventTarget {
  static opened: FakeSocket[] = [];
  readonly url: string;
  constructor(url: string | URL) {
    super();
    this.url = String(url);
    FakeSocket.opened.push(this);
    queueMicrotask(() => this.dispatchEvent(new Event("open")));
  }
  receive(data: unknown): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data) }));
  }
  close(code = 1000): void {
    this.dispatchEvent(new CloseEvent("close", { code }));
  }
}

export function installSockets(): typeof FakeSocket {
  FakeSocket.opened = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  return FakeSocket;
}
