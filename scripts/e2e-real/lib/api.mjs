// @ts-check
/**
 * The staging API, through the typed client generated from its OpenAPI file
 * (@ce/client), so the harness calls the real routes with their real
 * shapes. The session is BuildBase's session id in the API's HttpOnly
 * cookie (D-012), which a script sends itself; the workspace goes in
 * X-Workspace-Id as the app sends it.
 */
import { createApiClient } from "@ce/client/http";
import { z } from "zod";
import { roundTripError } from "./errors.mjs";

/** The API's session cookie (apps/api/src/http/routes/auth/cookie.ts). */
export const SESSION_COOKIE = "__Host-ce_session";

/** @typedef {(url: string, init?: RequestInit) => Promise<Response>} Fetch */
/** @typedef {import("@ce/client/http").ApiClient} ApiClient */

/**
 * @typedef {object} ApiSession
 * @property {ApiClient} client
 * @property {(sessionId: string) => void} useSession
 * @property {() => string | null} sessionId
 * @property {(workspaceId: string) => void} useWorkspace
 */

/**
 * @param {{ fetch: Fetch, baseUrl: string }} options
 * @returns {ApiSession}
 */
export function apiSession({ fetch, baseUrl }) {
  /** @type {string | null} */
  let cookie = null;
  /** @type {string | null} */
  let workspaceId = null;

  /** @type {Fetch} */
  const withCookie = async (url, init = {}) => {
    const headers = new Headers(init.headers);
    if (cookie !== null) headers.set("Cookie", `${SESSION_COOKIE}=${cookie}`);
    const response = await fetch(url, { ...init, headers });
    for (const line of response.headers.getSetCookie()) {
      const [pair = ""] = line.split(";");
      const at = pair.indexOf("=");
      if (at > 0 && pair.slice(0, at).trim() === SESSION_COOKIE) {
        const value = pair.slice(at + 1).trim();
        cookie = value === "" ? null : value;
      }
    }
    return response;
  };

  return {
    client: createApiClient({ baseUrl, fetch: withCookie, workspaceId: () => workspaceId }),
    useSession: (sessionId) => void (cookie = sessionId),
    sessionId: () => cookie,
    useWorkspace: (id) => void (workspaceId = id),
  };
}

const workspaceList = z.array(z.object({ _id: z.string(), name: z.string().optional() }));
const workspaceAnswer = z.union([workspaceList, z.object({ data: workspaceList })]);

/**
 * The BuildBase workspace to act in: E2E_WORKSPACE_ID, or the person's only
 * one. Read with the session from BuildBase's workspace list, the route the
 * SDK's `getWorkspaces()` calls.
 * @param {{ fetch: Fetch, serverUrl: string, sessionId: string, wanted: string | undefined }} options
 * @returns {Promise<{ id: string, name: string }>}
 */
export async function chooseWorkspace({ fetch, serverUrl, sessionId, wanted }) {
  const response = await fetch(`${serverUrl.replace(/\/+$/, "")}/api/v1/public/workspaces`, {
    headers: { "x-session-id": sessionId, Accept: "application/json" },
  });
  if (!response.ok)
    throw roundTripError(
      "noWorkspace",
      `BuildBase answered ${response.status} to the workspace list.`,
    );
  const parsed = workspaceAnswer.parse(await response.json());
  const list = Array.isArray(parsed) ? parsed : parsed.data;
  const found =
    wanted === undefined
      ? list.length === 1
        ? list[0]
        : undefined
      : list.find((ws) => ws._id === wanted);
  if (found === undefined)
    throw roundTripError(
      "noWorkspace",
      wanted === undefined
        ? `The test person belongs to ${list.length} workspaces; set E2E_WORKSPACE_ID to one of them.`
        : "E2E_WORKSPACE_ID is not a workspace of the test person.",
    );
  return { id: found._id, name: found.name ?? found._id };
}
