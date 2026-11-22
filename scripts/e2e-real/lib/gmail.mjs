// @ts-check
/**
 * The prospect's side of the round trip: the second Google test user's
 * Gmail, through the Gmail API with the refresh token the person issued for
 * it (gmail.readonly and gmail.send). It reads what the sender's mailbox sent
 * and replies in the same Gmail thread. Every answer is parsed with zod.
 */
import { z } from "zod";
import { roundTripError } from "./errors.mjs";
import { decodeBase64Url, encodeBase64Url, headerMap } from "./headers.mjs";

export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

const tokenAnswer = z.object({ access_token: z.string().min(1) });
const profileAnswer = z.object({ emailAddress: z.string() });
const listAnswer = z.object({
  messages: z.array(z.object({ id: z.string(), threadId: z.string() })).optional(),
});
const rawAnswer = z.object({
  id: z.string(),
  threadId: z.string(),
  labelIds: z.array(z.string()).optional(),
  raw: z.string(),
});
const header = z.object({ name: z.string(), value: z.string() });
const threadAnswer = z.object({
  id: z.string(),
  messages: z.array(
    z.object({
      id: z.string(),
      threadId: z.string(),
      labelIds: z.array(z.string()).optional(),
      payload: z.object({ headers: z.array(header).optional() }).optional(),
    }),
  ),
});
const sendAnswer = z.object({ id: z.string(), threadId: z.string() });

/** Headers the thread reads ask Gmail for. */
const THREAD_HEADERS = ["From", "To", "Subject", "Message-ID", "In-Reply-To", "References"];

/**
 * @typedef {object} GmailMessage
 * @property {string} id
 * @property {string} threadId
 * @property {string[]} labelIds
 * @property {Map<string, string[]>} headers
 */

/**
 * @typedef {object} ProspectGmail
 * @property {() => Promise<string>} address
 * @property {(q: string) => Promise<{ id: string, threadId: string }[]>} search
 * @property {(id: string) => Promise<GmailMessage & { raw: string }>} message
 * @property {(threadId: string) => Promise<GmailMessage[]>} thread
 * @property {(raw: string, threadId: string) => Promise<{ id: string, threadId: string }>} send
 */

/**
 * @param {object} options
 * @param {(url: string, init?: RequestInit) => Promise<Response>} options.fetch
 * @param {{ clientId: string, clientSecret: string, refreshToken: string }} options.google
 * @returns {ProspectGmail}
 */
export function prospectGmail({ fetch, google }) {
  /** @type {string | null} */
  let accessToken = null;

  async function refresh() {
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: google.clientId,
        client_secret: google.clientSecret,
        refresh_token: google.refreshToken,
      }).toString(),
    });
    // Google's error names (invalid_grant, invalid_client) say what to fix; never the token.
    if (!response.ok)
      throw roundTripError(
        "googleRefused",
        `Google refused the prospect's refresh token (${response.status}).`,
      );
    accessToken = tokenAnswer.parse(await response.json()).access_token;
    return accessToken;
  }

  /**
   * @template T
   * @param {string} path
   * @param {z.ZodType<T>} answer
   * @param {RequestInit} [init]
   * @returns {Promise<T>}
   */
  async function call(path, answer, init = {}) {
    for (const fresh of [false, true]) {
      const token = accessToken === null || fresh ? await refresh() : accessToken;
      const response = await fetch(`${GMAIL_API}${path}`, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${token}` },
      });
      if (response.status === 401 && !fresh) continue;
      if (!response.ok)
        throw roundTripError(
          "googleRefused",
          `Gmail answered ${response.status} to ${path.split("?")[0] ?? path}.`,
        );
      return answer.parse(await response.json());
    }
    throw roundTripError("googleRefused", "Gmail refused the prospect's access token.");
  }

  return {
    async address() {
      return (await call("/profile", profileAnswer)).emailAddress.toLowerCase();
    },
    async search(q) {
      const query = new URLSearchParams({ q, includeSpamTrash: "true" });
      return (await call(`/messages?${query.toString()}`, listAnswer)).messages ?? [];
    },
    async message(id) {
      const found = await call(`/messages/${encodeURIComponent(id)}?format=raw`, rawAnswer);
      const raw = decodeBase64Url(found.raw);
      return { ...found, labelIds: found.labelIds ?? [], raw, headers: headerMap(raw) };
    },
    async thread(threadId) {
      const query = new URLSearchParams({ format: "metadata" });
      for (const name of THREAD_HEADERS) query.append("metadataHeaders", name);
      const path = `/threads/${encodeURIComponent(threadId)}?${query.toString()}`;
      const found = await call(path, threadAnswer);
      return found.messages.map((message) => {
        /** @type {Map<string, string[]>} */
        const headers = new Map();
        for (const { name, value } of message.payload?.headers ?? []) {
          const key = name.toLowerCase();
          headers.set(key, [...(headers.get(key) ?? []), value]);
        }
        return { ...message, labelIds: message.labelIds ?? [], headers };
      });
    },
    async send(raw, threadId) {
      return call("/messages/send", sendAnswer, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw: encodeBase64Url(raw), threadId }),
      });
    },
  };
}
