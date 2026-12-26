// @ts-check
/**
 * The dry run's stand-in for the staging API: the routes the round trip
 * calls, at their real paths, with sessions checked against the fake
 * BuildBase. Every request and answer is checked against
 * apps/api/openapi.json (`contract.mjs`); a mismatch is kept in
 * `violations`, which fails the dry run.
 */
import { newId } from "@ce/core/ids";
import { checkRequest, checkResponse, loadOpenApi } from "./contract.mjs";
import { draftAnswer, failure, threadAnswer } from "./staging-state.mjs";
import { HAPPY_PATH } from "./staging-mail.mjs";
import { stagingReads } from "./staging-reads.mjs";

const SESSION_COOKIE = "__Host-ce_session";
const PUBLIC = new Set(["getHealth", "getConfig", "verifySignIn", "readSession"]);

/** @typedef {{ status: number, body: unknown, headers?: Record<string, string> }} Answer */

/**
 * @param {object} world
 * @param {string} world.apiUrl
 * @param {import("@ce/testing").FakeBuildBase} world.buildbase
 * @param {string} world.workspaceId
 * @param {import("@ce/testing").FakeClock} world.clock
 * @param {import("./staging-state.mjs").StagingState} world.state
 * @param {ReturnType<typeof import("./staging-mail.mjs").createStagingMail>} world.mail
 * @param {import("./staging-mail.mjs").Scenario} [world.scenario]
 */
export function createStagingDouble(world) {
  const { buildbase, state, mail, clock } = world;
  const scenario = world.scenario ?? HAPPY_PATH;
  const doc = loadOpenApi();
  /** @type {string[]} */
  const violations = [];
  const reads = stagingReads({ ...world, scenario });

  /** @param {string} sessionId */
  async function profile(sessionId) {
    const response = await buildbase.fetch(`${buildbase.baseUrl}/api/v1/public/profile`, {
      headers: { "x-session-id": sessionId },
    });
    if (!response.ok) return null;
    const user = /** @type {{ _id: string, email: string, name?: string }} */ (
      await response.json()
    );
    return { id: user._id, email: user.email, ...(user.name ? { name: user.name } : {}) };
  }

  /** @param {string} sessionId @param {Awaited<ReturnType<typeof profile>>} user */
  const sessionBody = (sessionId, user) => ({
    session: { user, sessionId, signedInAt: clock.now(), instanceAdmin: true },
  });

  /**
   * @param {string} operationId
   * @param {{ params: Record<string, string>, query: URLSearchParams, body: any, sessionId: string | null }} input
   * @returns {Promise<Answer>}
   */
  async function answer(operationId, input) {
    const { params, query, body } = input;
    switch (operationId) {
      case "getHealth":
        return {
          status: 200,
          body: {
            status: "ok",
            setup: { status: "complete", adminClaimed: true },
            vault: { status: "ok" },
          },
        };
      case "getConfig":
        return {
          status: 200,
          body: {
            apiBaseUrl: world.apiUrl,
            buildbase: {
              serverUrl: buildbase.baseUrl,
              orgId: buildbase.config.orgId,
              clientId: buildbase.config.clientId,
            },
          },
        };
      case "verifySignIn": {
        const response = await buildbase.fetch(`${buildbase.baseUrl}/api/v1/auth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: body.code,
            orgId: buildbase.config.orgId,
            clientId: buildbase.config.clientId,
            clientSecret: buildbase.config.clientSecret,
          }),
        });
        if (!response.ok) return failure(401, "auth.code_refused", "BuildBase refused the code.");
        const { data } = /** @type {{ data: { sessionId: string } }} */ (await response.json());
        const user = await profile(data.sessionId);
        if (user === null) return failure(401, "auth.signed_out", "Sign in to continue.");
        return {
          status: 200,
          body: sessionBody(data.sessionId, user),
          headers: {
            "Set-Cookie": `${SESSION_COOKIE}=${data.sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax`,
          },
        };
      }
      case "readSession": {
        const user = input.sessionId === null ? null : await profile(input.sessionId);
        return user === null || input.sessionId === null
          ? failure(401, "auth.signed_out", "Sign in to continue.")
          : { status: 200, body: sessionBody(input.sessionId, user) };
      }
      case "createSequence": {
        const id = newId("seq");
        const at = clock.now();
        const steps = body.steps.map((/** @type {any} */ step, /** @type {number} */ index) => ({
          position: index + 1,
          ...step,
        }));
        const sequence = {
          id,
          name: body.name,
          version: 1,
          stepsVersion: 1,
          steps,
          createdAt: at,
          updatedAt: at,
        };
        state.sequences.set(id, sequence);
        return { status: 201, body: sequence };
      }
      case "enrolContact": {
        const sequence = state.sequences.get(params.id ?? "");
        if (sequence === undefined) return failure(404, "sequence.not_found", "No such sequence.");
        if (body.mailboxId !== state.mailbox.id)
          return failure(403, "auth.forbidden", "Not your mailbox.");
        if (!scenario.footer)
          return failure(422, "sequence.footer_required", "Save the compliance footer first.");
        /** @type {import("./staging-state.mjs").Enrolment} */
        const enrolment = {
          id: newId("enr"),
          sequenceId: sequence.id,
          sequenceVersion: sequence.version,
          mailboxId: body.mailboxId,
          email: String(body.email).toLowerCase(),
          name: body.name ?? null,
          timeZone: body.timeZone ?? "UTC",
          status: "active",
          pauseReason: null,
          resumeAt: null,
          stopReason: null,
          stepsSent: 0,
          lastSentAt: null,
          createdAt: clock.now(),
          endedAt: null,
          needsALook: false,
          heldBy: null,
          nextAt: null,
        };
        state.enrolments.set(enrolment.id, enrolment);
        return { status: 201, body: enrolment };
      }
      case "listEnrollments": {
        const items = [...state.enrolments.values()]
          .filter((item) => item.sequenceId === params.id)
          .reverse();
        return { status: 200, body: { items, next: null, nextCursor: null } };
      }
      case "listThreads": {
        const wanted = query.get("mailboxId");
        const items = [...state.threads.values()]
          .filter(() => wanted === null || wanted === state.mailbox.id)
          .map((thread) => threadAnswer(state, thread))
          .reverse();
        return { status: 200, body: { items, next: null, nextCursor: null } };
      }
      case "getThread": {
        const thread = state.threads.get(params.id ?? "");
        if (thread === undefined) return failure(404, "thread.not_found", "No such thread.");
        // The API answers no Message-ID header; the stand-in keeps it only to match replies.
        const messages = thread.messages.map((message) => {
          const shown = { ...message };
          Reflect.deleteProperty(shown, "messageId");
          return shown;
        });
        return {
          status: 200,
          body: { thread: threadAnswer(state, thread), messages, triage: thread.triage },
        };
      }
      case "getThreadDraft": {
        const draft = [...state.drafts.values()]
          .filter((item) => item.threadId === query.get("threadId"))
          .at(-1);
        return {
          status: 200,
          body: { draft: draft === undefined ? null : draftAnswer(state, draft) },
        };
      }
      case "getDraft": {
        const draft = state.drafts.get(params.id ?? "");
        if (draft === undefined) return failure(404, "draft.not_found", "No such draft.");
        return { status: 200, body: { draft: draftAnswer(state, draft) } };
      }
      case "approveDraft": {
        const draft = state.drafts.get(params.id ?? "");
        if (draft === undefined) return failure(404, "draft.not_found", "No such draft.");
        if (body.version !== draft.version)
          return failure(409, "draft.version_changed", "A newer version exists.");
        const at = clock.now();
        draft.status = "approved";
        draft.approval = {
          id: newId("drf"),
          state: "pending",
          version: draft.version,
          draftedVersion: 1,
          edited: false,
          diff: [],
          approvedBy: "dry-run",
          approvedAt: at,
          sendAt: mail.sendAt(),
          undoneBy: null,
          undoneAt: null,
          sentAt: null,
          messageId: null,
          outcomeCode: null,
        };
        return { status: 200, body: { draft: draftAnswer(state, draft) } };
      }
      default:
        return reads(operationId, input);
    }
  }

  /**
   * @param {string} url
   * @param {RequestInit} [init]
   * @returns {Promise<Response>}
   */
  async function fetch(url, init = {}) {
    const request = new Request(url, init);
    const target = new URL(request.url);
    const text = await request.text();
    const body = text === "" ? undefined : JSON.parse(text);
    const checked = checkRequest(doc, {
      method: request.method,
      path: target.pathname,
      query: target.searchParams,
      body,
    });
    violations.push(...checked.problems.map((problem) => `request: ${problem}`));
    if (checked.operation === null || checked.problems.length > 0) {
      const refused = failure(
        checked.operation === null ? 404 : 400,
        "validation.invalid_input",
        checked.problems.join("; "),
      );
      return Response.json(refused.body, { status: refused.status });
    }
    await mail.tick();
    const cookie = (request.headers.get("cookie") ?? "")
      .split(/;\s*/)
      .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
    const sessionId = cookie === undefined ? null : cookie.slice(SESSION_COOKIE.length + 1);
    const operationId = String(checked.operation.operationId);
    /** @type {Answer} */
    let result;
    if (!PUBLIC.has(operationId) && (sessionId === null || (await profile(sessionId)) === null))
      result = failure(401, "auth.signed_out", "Sign in to continue.");
    else if (
      !PUBLIC.has(operationId) &&
      request.headers.get("x-workspace-id") !== world.workspaceId
    )
      result = failure(403, "auth.forbidden", "Not a workspace of this person.");
    else
      result = await answer(operationId, {
        params: checked.params,
        query: target.searchParams,
        body,
        sessionId,
      });
    violations.push(
      ...checkResponse(doc, checked.operation, result.status, result.body).map(
        (problem) => `answer: ${problem}`,
      ),
    );
    return Response.json(result.body, { status: result.status, headers: result.headers ?? {} });
  }

  return { fetch, violations, scenario };
}
