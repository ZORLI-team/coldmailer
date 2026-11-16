/**
 * The facade's `notify` (docs/ARCHITECTURE.md, Platform facade; F-031):
 * BuildBase notification events, sent with the service session (AC-F011-3)
 * on the SDK's own route, `POST /api/v1/public/workspaces/{id}/notifications/send`
 * with `{ event, userId?, data? }` (`notification.send` in `@buildbase/sdk`
 * 1.2). BuildBase applies the organisation's event settings and each
 * person's preferences (AC-F031-2) and answers which channels it used.
 *
 * Also who to tell: a workspace's admins (its creator and the members with
 * the `admin` role) and, for an instance admin, the first workspace of the
 * organisation they belong to, since BuildBase sends inside a workspace.
 *
 * Answers are parsed with zod. A 401 forgets the service session, and that,
 * no answer or a 5xx is `dependency.unavailable` (retried); a 403 or 404
 * (the workspace or person is gone) is a notification not sent. Nothing is
 * logged here.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import { createBuildBaseHttp, type BuildBaseHttp } from "./http.ts";
import { forgetServiceSessions } from "./service-session.ts";
import { listWorkspaces } from "./workspace-list.ts";
import { buildBaseOf } from "./worker.ts";

const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
const CHECK = "notification_send";
const ADMIN_ROLE = "admin";

const resultSchema = z.object({
  sent: z.boolean(),
  channels: z.object({ email: z.boolean(), push: z.boolean() }).optional(),
  reason: z.string().optional(),
});
const resultAnswer = z.union([
  z.object({ data: resultSchema }).transform((answer) => answer.data),
  resultSchema,
]);
const REASON = /^[a-z][a-z0-9_]{0,63}$/;

/** Template merge data; `message` is the push body (`NotificationData` in the SDK). */
export interface NotificationData {
  readonly title: string;
  readonly message: string;
  /** A path in the app, such as `/inbox?thread=thr_...`, or null. */
  readonly link: string | null;
  readonly [field: string]: string | number | boolean | null;
}

export interface NotificationRequest {
  /** The BuildBase workspace id. */
  readonly workspaceId: string;
  /** The BuildBase notification event, as set up in the console. */
  readonly event: string;
  readonly userId: string;
  readonly data: NotificationData;
}

export interface NotificationResult {
  readonly sent: boolean;
  readonly email: boolean;
  readonly push: boolean;
  /** BuildBase's short reason when nothing was sent (`no_recipients`, `event_disabled`, ...). */
  readonly reason: string | null;
}

export interface BuildBaseNotifier {
  send(request: NotificationRequest): Promise<NotificationResult>;
  /** The workspace's creator and its members with the `admin` role. */
  admins(workspaceId: string): Promise<string[]>;
  /** The first workspace of the organisation the person belongs to, or null. */
  workspaceOf(userId: string): Promise<string | null>;
}

function unavailable(check: string, status?: number, cause?: unknown): AppError {
  return new AppError(CORE_ERRORS.unavailable, {
    details: { service: "buildbase", check, ...(status === undefined ? {} : { status }) },
    ...(cause === undefined ? {} : { cause }),
  });
}

function reasonOf(value: string | undefined, fallback: string | null): string | null {
  return value !== undefined && REASON.test(value) ? value : fallback;
}

export interface NotifierOptions {
  readonly serverUrl: string;
  readonly http: BuildBaseHttp;
  readonly sessionId: () => Promise<string>;
  readonly fetch: Fetch;
}

export function createBuildBaseNotifier(options: NotifierOptions): BuildBaseNotifier {
  const { http, sessionId, fetch: send } = options;
  const base = options.serverUrl.replace(/\/+$/, "");

  /** A read with the service session; BuildBase ending it forgets it and retries later. */
  async function asService<T>(check: string, read: (session: string) => Promise<T>): Promise<T> {
    const session = await sessionId();
    try {
      return await read(session);
    } catch (error) {
      if (error instanceof AppError && error.code === CORE_ERRORS.signedOut.code) {
        forgetServiceSessions();
        throw unavailable(check, STATUS_UNAUTHORIZED, error);
      }
      throw error;
    }
  }
  const members = (workspaceId: string) =>
    asService("workspace_members", (session) => http.members(session, workspaceId));

  return Object.freeze({
    async send(request) {
      const path = `/api/v1/public/workspaces/${encodeURIComponent(request.workspaceId)}/notifications/send`;
      let response: Response;
      try {
        response = await send(`${base}${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-session-id": await sessionId() },
          body: JSON.stringify({
            event: request.event,
            userId: request.userId,
            data: request.data,
          }),
        });
      } catch (error) {
        throw unavailable(CHECK, undefined, error);
      }
      if (response.status === STATUS_UNAUTHORIZED) {
        forgetServiceSessions();
        throw unavailable(CHECK, response.status);
      }
      if (response.status === STATUS_FORBIDDEN || response.status === STATUS_NOT_FOUND)
        return { sent: false, email: false, push: false, reason: "not_reachable" };
      if (!response.ok) throw unavailable(CHECK, response.status);
      const parsed = resultAnswer.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw unavailable(CHECK, response.status);
      const { sent, channels, reason } = parsed.data;
      return {
        sent,
        email: channels?.email ?? false,
        push: channels?.push ?? false,
        reason: sent ? null : reasonOf(reason, "not_sent"),
      };
    },
    async admins(workspaceId) {
      const [workspace, list] = await Promise.all([
        asService("workspace", (session) => http.workspace(session, workspaceId)),
        members(workspaceId),
      ]);
      const ids = (list ?? [])
        .filter((member) => member.role === ADMIN_ROLE)
        .map((member) => member.user);
      const creator = workspace?.createdBy;
      return [...new Set(creator === undefined || creator === null ? ids : [creator, ...ids])];
    },
    async workspaceOf(userId) {
      const session = { kind: "service" as const, sessionId: await sessionId(), expiresAt: 0 };
      for (const workspaceId of await listWorkspaces({ serverUrl: base }, session, send)) {
        const list = await members(workspaceId);
        if (list?.some((member) => member.user === userId) === true) return workspaceId;
      }
      return null;
    },
  } satisfies BuildBaseNotifier);
}

/** The notifier on the running Worker: BuildBase's details from setup, the service session. */
export function notifierOf(
  env: WorkerBindings,
  logger: Logger,
  fetchImpl?: Fetch,
): BuildBaseNotifier {
  const send = fetchImpl ?? correlatedFetch(logger.correlationId);
  const facade = buildBaseOf(env, logger, send);
  let ready: Promise<NotifierOptions> | undefined;
  const options = () =>
    (ready ??= facade.server().then((server) => ({
      serverUrl: server.serverUrl,
      http: createBuildBaseHttp(server, send),
      sessionId: async () => (await facade.serviceSession()).sessionId,
      fetch: send,
    })));
  return Object.freeze({
    send: async (request) => createBuildBaseNotifier(await options()).send(request),
    admins: async (workspaceId) => createBuildBaseNotifier(await options()).admins(workspaceId),
    workspaceOf: async (userId) => createBuildBaseNotifier(await options()).workspaceOf(userId),
  } satisfies BuildBaseNotifier);
}
