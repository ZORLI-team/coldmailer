// @ts-check
/**
 * `pnpm e2e:live`: an end-to-end check of a running deployment with the
 * organisation's real BuildBase, from first-run setup to every screen. It
 * needs only the org API token, read from the environment and never printed
 * or written anywhere:
 *
 *   BUILDBASE_API_TOKEN=<orgId>:<secret> pnpm e2e:live
 *   E2E_API_URL / E2E_APP_URL   default: staging on workers.dev
 *   E2E_SCREENSHOTS=dir         also save a screenshot of each screen
 *
 * 1. The deployment: health, vault, setup complete, public config.
 * 2. A real BuildBase session: the org API token swapped at BuildBase's
 *    `POST /api/v1/public/token/exchange` (the token's own user), then the
 *    API's `/v1/auth/session` with it.
 * 3. A workspace that user belongs to, provisioned on first use (CR-109).
 * 4. Every list route of the API in that workspace answers 200.
 * 5. A small write flow that emails nobody: an offer, a sequence, a saved
 *    view (removed again).
 * 6. Every main screen in headless Chromium: no error notice, no page error.
 *
 * Instance routes (instance admins only) are reported, not failed, when the
 * token's user is not an instance admin. Exit 0 only when every check passed.
 *
 * Not covered, and cannot be (CR-117): changes that need a recent sign-in
 * (`auth.recent_sign_in_required`: the webhook secret, the agent client,
 * provider keys, exports). The exchanged session has no sign-in time
 * (`signedInAt` is null), so the API never counts it as recent; only a person
 * signing in through the browser can make them (docs/self-hosting/README.md).
 */

const API = (process.env.E2E_API_URL ?? "https://coldmailer-api.zorli.workers.dev").replace(
  /\/+$/,
  "",
);
const APP = (process.env.E2E_APP_URL ?? "https://coldmailer-app.zorli.workers.dev").replace(
  /\/+$/,
  "",
);
const TOKEN = process.env.BUILDBASE_API_TOKEN ?? "";
import { SESSION_COOKIE, screens } from "./screens.mjs";

const SHOTS = process.env.E2E_SCREENSHOTS ?? "";

/** @type {{ name: string; ok: boolean; note: string }[]} */
const results = [];
/** @param {string} name @param {boolean} ok @param {string} [note] */
function record(name, ok, note = "") {
  results.push({ name, ok, note });
  process.stdout.write(`${ok ? "pass" : "FAIL"}  ${name}${note ? `  (${note})` : ""}\n`);
}

/** @param {string} path @param {RequestInit & { session?: string; workspace?: string }} [init] */
async function api(path, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("origin", APP);
  if (init.session) headers.set("cookie", `${SESSION_COOKIE}=${init.session}`);
  if (init.workspace) headers.set("x-workspace-id", init.workspace);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(`${API}${path}`, { ...init, headers });
  const text = await response.text();
  /** @type {any} */
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

/** @param {any} body */
const codeOf = (body) => (body && typeof body === "object" ? (body.error?.code ?? "") : "");

async function deployment() {
  const health = await api("/health");
  record("health answers ok", health.status === 200 && health.body?.status === "ok");
  record(
    "vault opens with MASTER_KEY",
    health.body?.vault?.status === "ok",
    health.body?.vault?.code ?? "",
  );
  record("first-run setup is complete", health.body?.setup?.status === "complete");
  const config = await api("/config.json");
  record(
    "public config names BuildBase",
    config.status === 200 && Boolean(config.body?.buildbase?.orgId),
  );
  return config.body?.buildbase?.serverUrl ?? "https://api.console.buildbase.app";
}

/** @param {string} serverUrl */
async function buildBaseSession(serverUrl) {
  const response = await fetch(`${serverUrl.replace(/\/+$/, "")}/api/v1/public/token/exchange`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: TOKEN }),
  });
  /** @type {any} */
  const answer = await response.json().catch(() => null);
  const sessionId = answer?.sessionId ?? answer?.data?.sessionId;
  record(
    "BuildBase swaps the org API token for a session",
    typeof sessionId === "string",
    `HTTP ${response.status}`,
  );
  if (typeof sessionId !== "string") return null;
  const listed = await fetch(`${serverUrl.replace(/\/+$/, "")}/api/v1/public/workspaces`, {
    headers: { "x-session-id": sessionId },
  });
  /** @type {any} */
  const raw = await listed.json().catch(() => null);
  const workspaces = Array.isArray(raw) ? raw : (raw?.data ?? []);
  record(
    "BuildBase lists the user's workspaces",
    workspaces.length > 0,
    `${workspaces.length} found`,
  );
  return { sessionId, workspace: workspaces[0]?._id ?? null };
}

/** @param {string} session */
async function signedIn(session) {
  const answer = await api("/v1/auth/session", { session });
  record("the API accepts the BuildBase session", answer.status === 200, `HTTP ${answer.status}`);
  return answer.body?.session?.instanceAdmin === true || answer.body?.instanceAdmin === true;
}

/** @param {string} session @param {string} workspace @param {boolean} admin */
async function everyListRoute(session, workspace, admin) {
  /** @type {any} */
  const spec = (await api("/openapi.json")).body;
  const routes = Object.entries(spec.paths)
    .filter(
      ([path, item]) =>
        /** @type {any} */ (item).get && !path.includes("{") && path.startsWith("/v1/"),
    )
    // A route that needs a query parameter (a thread, a contact) is reached through its screen.
    .filter(
      ([, item]) =>
        !(
          /** @type {any} */ (item.get.parameters ?? []).some(
            (/** @type {any} */ p) => p.in === "query" && p.required,
          )
        ),
    )
    .map(([path, item]) => ({
      path,
      permission: /** @type {any} */ (item).get["x-permission"] ?? "",
    }));
  for (const { path, permission } of routes) {
    if (path === "/v1/search") continue; // needs a query; covered by the inbox screen
    const answer = await api(path, { session, workspace });
    const instanceOnly = String(permission).startsWith("instance_");
    if (instanceOnly && !admin && answer.status === 403) {
      record(`GET ${path}`, true, "instance admins only; the token's user is not one");
      continue;
    }
    record(
      `GET ${path}`,
      answer.status === 200,
      answer.status === 200 ? "" : `HTTP ${answer.status} ${codeOf(answer.body)}`,
    );
  }
}

/** @param {string} session @param {string} workspace */
async function writeFlow(session, workspace) {
  const stamp = new Date().toISOString().slice(0, 16);
  const offer = await api("/v1/offers", {
    session,
    workspace,
    method: "POST",
    body: JSON.stringify({
      name: `E2E live check ${stamp}`,
      oneLiner: "A check offer made by pnpm e2e:live.",
      productUrl: null,
      valueProps: ["Checks the deployment end to end"],
      proofPoints: ["Runs against the real BuildBase"],
      pricing: { text: null, published: false },
    }),
  });
  record(
    "create an offer",
    offer.status === 201 || offer.status === 200,
    `HTTP ${offer.status} ${codeOf(offer.body)}`,
  );
  const sequence = await api("/v1/sequences", {
    session,
    workspace,
    method: "POST",
    body: JSON.stringify({
      name: `E2E live check ${stamp}`,
      steps: [
        {
          delayDays: 0,
          subject: "Hello",
          body: "A check sequence made by pnpm e2e:live. Never enrolled.",
        },
      ],
    }),
  });
  record(
    "create a sequence",
    sequence.status === 201 || sequence.status === 200,
    `HTTP ${sequence.status} ${codeOf(sequence.body)}`,
  );
  const view = "e2e-live-check";
  const saved = await api(`/v1/saved-views/${view}`, {
    session,
    workspace,
    method: "PUT",
    body: JSON.stringify({ filters: { view: "all", mailboxId: null, filter: "all", query: null } }),
  });
  record(
    "save an inbox view",
    saved.status === 200 || saved.status === 201 || saved.status === 204,
    `HTTP ${saved.status} ${codeOf(saved.body)}`,
  );
  const removed = await api(`/v1/saved-views/${view}`, { session, workspace, method: "DELETE" });
  record(
    "remove the inbox view",
    removed.status === 200 || removed.status === 204,
    `HTTP ${removed.status}`,
  );
}

async function main() {
  if (!/^[^:\s]+:\S+$/.test(TOKEN)) {
    process.stderr.write(
      "e2e:live: set BUILDBASE_API_TOKEN to the org API token (<orgId>:<secret>).\n",
    );
    process.exit(2);
  }
  process.stdout.write(`e2e:live against ${API} and ${APP}\n`);
  const serverUrl = await deployment();
  const bb = await buildBaseSession(serverUrl);
  if (bb?.workspace) {
    const admin = await signedIn(bb.sessionId);
    const first = await api("/v1/events", { session: bb.sessionId, workspace: bb.workspace });
    record(
      "the workspace is provisioned on first use",
      first.status === 200,
      `HTTP ${first.status} ${codeOf(first.body)}`,
    );
    await everyListRoute(bb.sessionId, bb.workspace, admin);
    await writeFlow(bb.sessionId, bb.workspace);
    await screens({ api: API, app: APP, session: bb.sessionId, shots: SHOTS, record });
  }
  const failed = results.filter((result) => !result.ok);
  process.stdout.write(`\n${results.length - failed.length} of ${results.length} checks passed.\n`);
  process.exit(failed.length === 0 ? 0 : 1);
}

await main();
