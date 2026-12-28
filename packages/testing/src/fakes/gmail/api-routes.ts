/**
 * The Gmail API v1 routes a mail adapter calls: profile, send, messages,
 * threads, history (with expiry), watch and stop. Every call needs a live
 * access token with a fitting scope; scripted failures answer first.
 */
import type { Context } from "hono";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { MS_PER_DAY } from "@ce/core/time";
import type { GmailCore } from "./core.ts";
import { FAKE_GMAIL_WATCH_DAYS } from "./fixtures/google.ts";
import { googleError, takeFailure } from "./core.ts";
import { fromBase64Url, readHeaders, textBytes, toBase64Url } from "./headers.ts";
import type { GmailAccount, GmailMessage } from "./state.ts";
import { findMessage, insertMessage } from "./state.ts";
import type { ScopeNeed } from "./tokens.ts";
import { allows } from "./tokens.ts";

/** Gmail's default and largest page sizes for list and history calls. */
const DEFAULT_PAGE = 100;
const LARGEST_PAGE = 500;

const sendBody = z.object({ raw: z.string().min(1), threadId: z.string().min(1).optional() });
const watchBody = z.object({
  topicName: z.string().regex(/^projects\/[^/]+\/topics\/[^/]+$/),
  labelIds: z.array(z.string()).optional(),
});

type Format = "raw" | "full" | "metadata" | "minimal";

function resource(message: GmailMessage, format: Format, only: string[]): Record<string, unknown> {
  const base = {
    id: message.id,
    threadId: message.threadId,
    labelIds: [...message.labelIds],
    historyId: String(message.historyId),
    internalDate: String(message.internalDate),
    sizeEstimate: message.raw.length,
    snippet: "",
  };
  if (format === "minimal") return base;
  if (format === "raw") return { ...base, raw: toBase64Url(message.raw) };
  const wanted = only.map((name) => name.toLowerCase());
  const headers = message.headers.all
    .filter((header) => format === "full" || wanted.length === 0 || wanted.includes(header.key))
    .map((header) => ({ name: header.key, value: header.value }));
  return { ...base, payload: { mimeType: "message/rfc822", headers } };
}

function pageOf<T>(items: T[], c: Context): { page: T[]; nextPageToken?: string } {
  const max = Math.min(
    Number(c.req.query("maxResults") ?? DEFAULT_PAGE) || DEFAULT_PAGE,
    LARGEST_PAGE,
  );
  const start = Number(c.req.query("pageToken") ?? 0) || 0;
  const page = items.slice(start, start + max);
  return start + max < items.length ? { page, nextPageToken: String(start + max) } : { page };
}

export function apiRoutes(core: GmailCore): Hono<{ Variables: { account: GmailAccount } }> {
  const app = new Hono<{ Variables: { account: GmailAccount } }>();

  const guard = (need: ScopeNeed) =>
    createMiddleware<{ Variables: { account: GmailAccount } }>(async (c, next) => {
      const failure = takeFailure(core);
      if (failure) {
        const message = `Scripted failure ${failure.status}`;
        return googleError(c, failure.status, message, failure.reason);
      }
      const token = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1] ?? "";
      const grant = core.tokens.accessGrant(token);
      if (!grant) return googleError(c, 401, "Request had invalid authentication credentials.");
      if (!allows(grant.scopes, need))
        return googleError(c, 403, "Request had insufficient authentication scopes.");
      const user = c.req.param("user");
      const account = core.world.accounts.get(grant.address);
      if (!account || (user !== "me" && user?.toLowerCase() !== account.address))
        return googleError(c, 403, "Delegation denied.");
      c.set("account", account);
      await next();
      return undefined;
    });
  const read = guard("read");
  const send = guard("send");

  app.get("/gmail/v1/users/:user/profile", read, (c) => {
    const account = c.get("account");
    return c.json({
      emailAddress: account.address,
      messagesTotal: account.messages.length,
      threadsTotal: new Set(account.messages.map((m) => m.threadId)).size,
      historyId: String(account.historyId),
    });
  });

  app.post("/gmail/v1/users/:user/messages/send", send, async (c) => {
    const account = c.get("account");
    const body = sendBody.safeParse(await c.req.json().catch(() => null));
    const decoded = body.success ? fromBase64Url(body.data.raw) : null;
    if (!body.success || decoded === null) return googleError(c, 400, "Invalid raw message.");
    let raw = decoded;
    let headers = await readHeaders(raw);
    if (headers.recipients.length === 0) return googleError(c, 400, "Recipient address required");
    if (headers.messageId === undefined) {
      const generated = `<fake.${core.world.nextMessage + 1}@mail.gmail.com>`;
      raw = new Uint8Array([...textBytes(`Message-ID: ${generated}\r\n`), ...raw]);
      headers = await readHeaders(raw);
    }
    const at = core.clock.now();
    const message = insertMessage(core.world, account, {
      raw,
      headers,
      labelIds: ["SENT"],
      at,
      threadId: body.data.threadId ?? null,
    });
    core.world.submissions.push({
      address: account.address,
      messageId: headers.messageId ?? "",
      raw,
    });
    for (const recipient of new Set(headers.recipients)) {
      const other = core.world.accounts.get(recipient);
      if (other)
        insertMessage(core.world, other, { raw, headers, labelIds: ["INBOX", "UNREAD"], at });
    }
    return c.json({ id: message.id, threadId: message.threadId, labelIds: ["SENT"] });
  });

  app.get("/gmail/v1/users/:user/messages", read, (c) => {
    const account = c.get("account");
    const labels = c.req.queries("labelIds") ?? [];
    // As Gmail does: spam and trash are left out unless they are asked for.
    const everywhere = c.req.query("includeSpamTrash") === "true";
    const hidden = (m: GmailMessage) => m.labelIds.has("SPAM") || m.labelIds.has("TRASH");
    const msgId = /rfc822msgid:\s*(\S+)/i.exec(c.req.query("q") ?? "")?.[1];
    const wanted = msgId === undefined ? null : msgId.startsWith("<") ? msgId : `<${msgId}>`;
    const matches = [...account.messages]
      .reverse()
      .filter((m) => everywhere || !hidden(m))
      .filter((m) => labels.every((label) => m.labelIds.has(label)))
      .filter((m) => wanted === null || m.headers.messageId === wanted);
    const { page, nextPageToken } = pageOf(matches, c);
    return c.json({
      messages: page.map((m) => ({ id: m.id, threadId: m.threadId })),
      resultSizeEstimate: matches.length,
      ...(nextPageToken ? { nextPageToken } : {}),
    });
  });

  app.get("/gmail/v1/users/:user/messages/:id", read, (c) => {
    const message = findMessage(c.get("account"), c.req.param("id"));
    if (!message) return googleError(c, 404, "Requested entity was not found.");
    const format = (c.req.query("format") ?? "full") as Format;
    return c.json(resource(message, format, c.req.queries("metadataHeaders") ?? []));
  });

  app.get("/gmail/v1/users/:user/threads/:id", read, (c) => {
    const account = c.get("account");
    const messages = account.messages.filter((m) => m.threadId === c.req.param("id"));
    if (messages.length === 0) return googleError(c, 404, "Requested entity was not found.");
    const format = (c.req.query("format") ?? "full") as Format;
    const only = c.req.queries("metadataHeaders") ?? [];
    return c.json({
      id: c.req.param("id"),
      historyId: String(Math.max(...messages.map((m) => m.historyId))),
      messages: messages.map((m) => resource(m, format, only)),
    });
  });

  app.get("/gmail/v1/users/:user/history", read, (c) => {
    const account = c.get("account");
    const start = Number(c.req.query("startHistoryId"));
    if (!Number.isFinite(start) || start <= 0) return googleError(c, 400, "Invalid startHistoryId");
    if (start < account.historyFloor) return googleError(c, 404, "Requested entity was not found.");
    const label = c.req.query("labelId");
    const records = account.history.filter(
      (record) => record.id > start && (!label || record.message.labelIds.includes(label)),
    );
    const { page, nextPageToken } = pageOf(records, c);
    return c.json({
      history: page.map((record) => ({
        id: String(record.id),
        messages: [{ id: record.message.id, threadId: record.message.threadId }],
        messagesAdded: [{ message: record.message }],
      })),
      historyId: String(account.historyId),
      ...(nextPageToken ? { nextPageToken } : {}),
    });
  });

  app.post("/gmail/v1/users/:user/watch", read, async (c) => {
    const body = watchBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return googleError(c, 400, "Invalid topicName.");
    const account = c.get("account");
    const expiration = core.clock.now() + FAKE_GMAIL_WATCH_DAYS * MS_PER_DAY;
    account.watch = { topicName: body.data.topicName, expiration };
    return c.json({ historyId: String(account.historyId), expiration: String(expiration) });
  });

  app.post("/gmail/v1/users/:user/stop", read, (c) => {
    c.get("account").watch = null;
    return c.body(null, 204);
  });

  return app;
}
