// @ts-check
/**
 * A session for the test person. Two ways, both through routes that exist:
 *
 * - E2E_SESSION_ID: the session of a browser where the person signed in to
 *   staging as the test user (`GET /v1/auth/session` shows its `sessionId`).
 * - Otherwise BuildBase's hosted sign-in: the harness asks BuildBase for a
 *   sign-in page that returns to a listener on this machine, the person
 *   signs in there as the test user, and the one-time code is exchanged by
 *   the API's own `POST /v1/auth/verify`, as the app does.
 *
 * SDK 1.2 documents no exchange that turns an organisation token into a
 * named person's session (CR-009), so a person signs in once per run; when
 * CR-009 is answered with one, it replaces the hosted page here.
 */
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { z } from "zod";
import { roundTripError } from "./errors.mjs";

const requestAnswer = z.object({ data: z.object({ redirectUrl: z.url() }) });

/**
 * Opens the hosted page and answers the code it returns with.
 * @typedef {(page: { url: string, returnUrl: string, state: string }) => Promise<string>} SignInPage
 */

/**
 * @param {object} options
 * @param {import("./api.mjs").ApiSession} options.api
 * @param {(url: string, init?: RequestInit) => Promise<Response>} options.fetch
 * @param {string | undefined} options.sessionId
 * @param {number} options.port
 * @param {SignInPage} options.page
 * @returns {Promise<{ via: "session id" | "hosted sign-in", buildbase: { serverUrl: string, orgId: string, clientId: string } }>}
 */
export async function signIn({ api, fetch, sessionId, port, page }) {
  const { buildbase } = await api.client.call("getConfig");
  if (sessionId !== undefined) {
    api.useSession(sessionId);
    return { via: "session id", buildbase };
  }
  const returnUrl = `http://127.0.0.1:${port}/callback`;
  const state = randomBytes(16).toString("hex");
  const response = await fetch(`${buildbase.serverUrl.replace(/\/+$/, "")}/api/v1/auth/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orgId: buildbase.orgId,
      clientId: buildbase.clientId,
      redirect: { success: returnUrl, error: returnUrl },
      state,
    }),
  });
  if (!response.ok)
    throw roundTripError(
      "signInFailed",
      `BuildBase answered ${response.status} to the sign-in request.`,
    );
  const { redirectUrl } = requestAnswer.parse(await response.json()).data;
  const code = await page({ url: redirectUrl, returnUrl, state });
  await api.client.call("verifySignIn", { body: { code } });
  return { via: "hosted sign-in", buildbase };
}

/**
 * The real page: prints the address for the person to open, then waits for
 * BuildBase to send the browser back to 127.0.0.1 with the code.
 * @param {{ port: number, waitMs: number, say: (line: string) => void }} options
 * @returns {SignInPage}
 */
export function browserSignIn({ port, waitMs, say }) {
  return ({ url, state }) =>
    new Promise((resolve, reject) => {
      const server = createServer((request, response) => {
        const back = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
        if (back.pathname !== "/callback") {
          response.writeHead(404).end();
          return;
        }
        const code = back.searchParams.get("code");
        const fine = code !== null && back.searchParams.get("state") === state;
        response
          .writeHead(fine ? 200 : 400, { "Content-Type": "text/plain; charset=utf-8" })
          .end(
            fine
              ? "Signed in. Go back to the terminal."
              : "Sign-in failed. Go back to the terminal.",
          );
        finish(
          fine ? null : `BuildBase returned ${back.searchParams.get("error") ?? "no code"}.`,
          code,
        );
      });
      const timer = setTimeout(() => {
        finish("nobody signed in before the wait ran out.", null);
      }, waitMs);
      /** @param {string | null} problem @param {string | null} code */
      function finish(problem, code) {
        clearTimeout(timer);
        server.close();
        if (problem === null && code !== null) resolve(code);
        else reject(roundTripError("signInFailed", problem ?? "no code"));
      }
      server.listen(port, "127.0.0.1", () => {
        say("Sign in as the test sender in a browser on this machine:");
        say(`  ${url}`);
        say(
          `(BuildBase must allow ${`http://127.0.0.1:${port}/callback`} as a sign-in return address.)`,
        );
      });
    });
}
