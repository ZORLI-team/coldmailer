/**
 * The facade's `notify` (docs/ARCHITECTURE.md, Platform facade; F-031):
 * BuildBase notification events, sent with the SDK's
 * `BuildBase().withSession(id).notification.send` on the service credential's
 * session (AC-F011-3: the session the org API token was exchanged for; CR-116),
 * which is `POST /api/v1/public/workspaces/{id}/notifications/send` with
 * `{ event, userId?, data? }` as the HTTP API reference has it. BuildBase
 * applies the organisation's event settings and each person's preferences
 * (AC-F031-2) and answers which channels it used.
 *
 * Also who to tell: a workspace's admins (its creator and the members with
 * the `admin` role) and, for an instance admin, the first workspace of the
 * organisation they belong to, since BuildBase sends inside a workspace.
 *
 * Sending is not tried against the live server (it would notify people);
 * the route, method and body match the HTTP API reference and the SDK.
 *
 * Answers are parsed with zod. A 401 is `buildbase.api_token_refused`
 * (permanent: the token is wrong or the route does not take org tokens; the
 * cached token is forgotten); no answer or a 5xx is `dependency.unavailable`
 * (retried); a 403 or 404 (the workspace or person is gone) is a notification
 * not sent, and BuildBase's own reason goes to the log (CR-165): its status,
 * code and message, with addresses and secrets masked by the logger.
 */
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import {
  buildBaseClient,
  createBuildBaseHttp,
  enveloped,
  parsed,
  statusOf,
  unavailable,
  type BuildBaseHttp,
  type BuildBaseServer,
} from "./http.ts";
import { serviceCallRefused, type ServiceSession } from "./service-session.ts";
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
const resultAnswer = enveloped(resultSchema);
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

function reasonOf(value: string | undefined, fallback: string | null): string | null {
  return value !== undefined && REASON.test(value) ? value : fallback;
}

export interface NotifierOptions {
  readonly server: Pick<BuildBaseServer, "serverUrl" | "orgId">;
  readonly http: BuildBaseHttp;
  /** The service credential (the org API token), never a person's session. */
  readonly service: () => Promise<ServiceSession>;
  readonly fetch: Fetch;
  readonly logger: Logger;
}

/** BuildBase's code for a refusal (`NOTIFICATION_EVENT_NOT_SET_UP`), when it gave one. */
function refusalCodeOf(error: unknown): string | null {
  const code: unknown = error instanceof Error ? Reflect.get(error, "code") : undefined;
  return typeof code === "string" ? code : null;
}

export function createBuildBaseNotifier(options: NotifierOptions): BuildBaseNotifier {
  const { http, service, fetch: send, server, logger } = options;
  const client = buildBaseClient(server, send);

  const members = async (workspaceId: string) => http.members(await service(), workspaceId);

  return Object.freeze({
    async send(request) {
      let answer: unknown;
      try {
        const { sessionId } = await service();
        answer = await client
          .withSession(sessionId)
          .notification.send(request.workspaceId, request.event, request.userId, request.data);
      } catch (error) {
        const status = statusOf(error);
        if (status === STATUS_UNAUTHORIZED) throw serviceCallRefused(CHECK, status);
        if (status === STATUS_FORBIDDEN || status === STATUS_NOT_FOUND) {
          logger.warn("notification refused by BuildBase", {
            notification: request.event,
            status,
            code: refusalCodeOf(error),
            answer: error instanceof Error ? error.message : null,
          });
          return { sent: false, email: false, push: false, reason: "not_reachable" };
        }
        throw unavailable(CHECK, status, error);
      }
      const { sent, channels, reason } = parsed(CHECK, answer, resultAnswer);
      return {
        sent,
        email: channels?.email ?? false,
        push: channels?.push ?? false,
        reason: sent ? null : reasonOf(reason, "not_sent"),
      };
    },
    async admins(workspaceId) {
      const [workspace, list] = await Promise.all([
        service().then((session) => http.workspace(session, workspaceId)),
        members(workspaceId),
      ]);
      const ids = (list ?? [])
        .filter((member) => member.role === ADMIN_ROLE)
        .map((member) => member.user);
      const creator = workspace?.createdBy;
      return [...new Set(creator === undefined || creator === null ? ids : [creator, ...ids])];
    },
    async workspaceOf(userId) {
      for (const workspaceId of await listWorkspaces(server, await service(), send)) {
        const list = await members(workspaceId);
        if (list?.some((member) => member.user === userId) === true) return workspaceId;
      }
      return null;
    },
  } satisfies BuildBaseNotifier);
}

/** The notifier on the running Worker: BuildBase's details from setup, the service credential. */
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
      server,
      http: createBuildBaseHttp(server, send),
      service: () => facade.serviceSession(),
      fetch: send,
      logger,
    })));
  return Object.freeze({
    send: async (request) => createBuildBaseNotifier(await options()).send(request),
    admins: async (workspaceId) => createBuildBaseNotifier(await options()).admins(workspaceId),
    workspaceOf: async (userId) => createBuildBaseNotifier(await options()).workspaceOf(userId),
  } satisfies BuildBaseNotifier);
}
