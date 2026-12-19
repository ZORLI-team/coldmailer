/**
 * Microsoft Graph v1.0 mail endpoints, faked: the signed-in user, messages
 * by filter (`internetMessageId eq '…'`, `conversationId eq '…'`), a
 * message's MIME (`/$value`), `sendMail` and the `reply` action with a
 * base64 MIME body, and delta queries per folder (`Prefer:
 * odata.maxpagesize`, `$filter=receivedDateTime ge …` on the first round,
 * `@odata.nextLink` and `@odata.deltaLink`, 410 for an expired token).
 */
import type { Context } from "hono";
import { Hono } from "hono";
import { fromBase64Url, readHeaders } from "../gmail/headers.ts";
import { FAKE_GRAPH_PAGE_SIZE } from "./fixtures/microsoft.ts";
import { accountOf, graphError, takeFailure, type GraphCore } from "./core.ts";
import type { GraphAccount, GraphFolder, GraphMessage } from "./state.ts";
import { decodeToken, encodeToken, GRAPH_FOLDERS, insertMessage } from "./state.ts";

export const GRAPH_ROOT = "https://graph.microsoft.com/v1.0";
type Env = { Variables: { account: GraphAccount } };

const FOLDER_IDS: Readonly<Record<GraphFolder, string>> = {
  inbox: "AQMkInbox",
  sentitems: "AQMkSentItems",
  junkemail: "AQMkJunkEmail",
};

export function messageJson(message: GraphMessage) {
  const at = new Date(message.receivedAt).toISOString();
  return {
    id: message.id,
    conversationId: message.conversationId,
    internetMessageId: message.headers.messageId ?? null,
    subject: message.headers.subject ?? null,
    receivedDateTime: at,
    sentDateTime: at,
    parentFolderId: FOLDER_IDS[message.folder],
  };
}

function folderOf(name: string): GraphFolder | null {
  const lower = name.toLowerCase();
  return GRAPH_FOLDERS.find((folder) => folder === lower) ?? null;
}

const EQ_FILTER = /^(internetMessageId|conversationId) eq '((?:[^']|'')*)'$/;
const SINCE_FILTER = /^receivedDateTime ge (\S+)$/;

/** Messages matching an `eq` filter, oldest first; null when the filter is not one the fake reads. */
function filtered(messages: readonly GraphMessage[], filter: string | undefined) {
  if (filter === undefined) return [...messages];
  const match = EQ_FILTER.exec(filter);
  if (match === null) return null;
  const [, field, quoted = ""] = match;
  const value = quoted.replace(/''/g, "'");
  return messages.filter((message) =>
    field === "conversationId"
      ? message.conversationId === value
      : message.headers.messageId === value,
  );
}

function pageSize(c: Context): number {
  const match = /odata\.maxpagesize=(\d+)/.exec(c.req.header("prefer") ?? "");
  return match?.[1] ? Math.max(Number(match[1]), 1) : FAKE_GRAPH_PAGE_SIZE;
}

async function mimeOf(c: Context): Promise<Uint8Array | null> {
  if (!(c.req.header("content-type") ?? "").startsWith("text/plain")) return null;
  return fromBase64Url(await c.req.text());
}

export function mailRoutes(core: GraphCore): Hono<Env> {
  const app = new Hono<Env>();

  app.use("/v1.0/*", async (c, next) => {
    const failure = takeFailure(core);
    if (failure) return graphError(failure.status, "Scripted failure");
    const account = accountOf(core, c.req.header("authorization"));
    if (account === null) return graphError(401, "Access token is empty, expired or invalid.");
    c.set("account", account);
    return next();
  });

  app.get("/v1.0/me", (c) => {
    const account = c.get("account");
    return c.json({
      id: account.id,
      mail: account.directoryMail ?? account.address,
      userPrincipalName: account.address,
      proxyAddresses: account.directoryMail === undefined ? [`SMTP:${account.address}`] : [],
      displayName: account.name,
    });
  });

  const list = (c: Context<Env>, folder: GraphFolder | null) => {
    const own = c.get("account").messages.filter((m) => folder === null || m.folder === folder);
    const found = filtered(own, c.req.query("$filter"));
    if (found === null) return graphError(400, "Invalid filter clause");
    return c.json({ value: found.map(messageJson) });
  };
  app.get("/v1.0/me/messages", (c) => list(c, null));
  app.get("/v1.0/me/mailFolders/:folder/messages", (c) => {
    const folder = folderOf(c.req.param("folder"));
    return folder === null ? graphError(404, "Folder not found") : list(c, folder);
  });

  app.get("/v1.0/me/mailFolders/:folder/messages/delta", (c) => {
    const account = c.get("account");
    const folder = folderOf(c.req.param("folder"));
    if (folder === null) return graphError(404, "Folder not found");
    const text = c.req.query("$skiptoken") ?? c.req.query("$deltatoken");
    let token = text === undefined ? null : decodeToken(text);
    if (text !== undefined && (token?.epoch !== account.deltaEpoch || token.folder !== folder))
      return graphError(410, "The sync state is no longer valid; start a new delta round.");
    if (token === null) {
      const since = SINCE_FILTER.exec(c.req.query("$filter") ?? "")?.[1];
      const sinceAt = since === undefined ? null : Date.parse(since);
      token = { epoch: account.deltaEpoch, folder, after: 0, upTo: null, since: sinceAt };
    }
    const upTo = token.upTo ?? core.world.nextSeq;
    const { since } = token;
    const items = account.messages.filter(
      (m) =>
        m.folder === folder &&
        m.seq > token.after &&
        m.seq <= upTo &&
        (since === null || m.receivedAt >= since),
    );
    const size = pageSize(c);
    const page = items.slice(0, size);
    const base = `${GRAPH_ROOT}/me/mailFolders/${folder}/messages/delta`;
    const last = page.at(-1);
    const link =
      items.length > size && last
        ? {
            "@odata.nextLink": `${base}?$skiptoken=${encodeToken({ ...token, after: last.seq, upTo })}`,
          }
        : {
            "@odata.deltaLink": `${base}?$deltatoken=${encodeToken({ epoch: token.epoch, folder, after: upTo, upTo: null, since: null })}`,
          };
    return c.json({ value: page.map(messageJson), ...link });
  });

  const byId = (c: Context<Env>) =>
    c.get("account").messages.find((message) => message.id === c.req.param("id")) ?? null;
  app.get("/v1.0/me/messages/:id/$value", (c) => {
    const message = byId(c);
    if (message === null) return graphError(404, "The specified object was not found.");
    return new Response(message.raw.slice(), { headers: { "content-type": "text/plain" } });
  });
  app.get("/v1.0/me/messages/:id", (c) => {
    const message = byId(c);
    return message === null
      ? graphError(404, "The specified object was not found.")
      : c.json(messageJson(message));
  });

  const sendMime = async (c: Context<Env>, replyTo: GraphMessage | null) => {
    const account = c.get("account");
    const raw = await mimeOf(c);
    if (raw === null) return graphError(400, "The MIME content is not valid base64.");
    const headers = await readHeaders(raw);
    if (headers.recipients.length === 0) return graphError(400, "At least one recipient.");
    if (headers.from !== undefined && headers.from !== account.address)
      return graphError(
        403,
        "The user account which was used to submit this request does not have the right to send mail on behalf of the specified sending account.",
      );
    insertMessage(core.world, account, {
      raw,
      headers,
      folder: "sentitems",
      at: core.clock.now(),
      ...(replyTo === null ? {} : { conversationId: replyTo.conversationId }),
    });
    core.world.submissions.push({
      address: account.address,
      raw,
      via: replyTo === null ? "sendMail" : "reply",
      replyTo: replyTo?.id ?? null,
    });
    return c.body(null, 202);
  };
  app.post("/v1.0/me/sendMail", (c) => sendMime(c, null));
  app.post("/v1.0/me/messages/:id/reply", (c) => {
    const target = byId(c);
    return target === null
      ? graphError(404, "The specified object was not found.")
      : sendMime(c, target);
  });

  return app;
}
