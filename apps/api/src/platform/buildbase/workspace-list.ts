/**
 * The organisation's workspaces as BuildBase lists them (T-078): the SDK's
 * `getWorkspaces()` route, `GET /api/v1/public/workspaces`, called with the
 * service session (AC-F011-3), which reaches every workspace of the
 * organisation, never with a person's session. The service-session route is
 * still CR-009's question, so this is proved against the fake BuildBase.
 *
 * The answer is parsed with zod; only the workspace ids are kept. A 401
 * means BuildBase ended the service session, so the cached one is forgotten
 * and the next call buys a new one. No answer, a refusal, a 5xx or an answer
 * we cannot read is `dependency.unavailable`. Nothing is logged here.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import type { BuildBaseServer } from "./http.ts";
import { forgetServiceSessions, type ServiceSession } from "./service-session.ts";
import { buildBaseOf } from "./worker.ts";

const STATUS_UNAUTHORIZED = 401;
const CHECK = "workspace_list";

const workspaceSchema = z.object({ _id: z.string().min(1) });
const listSchema = z.array(workspaceSchema);
/** BuildBase answers the bare list or a `{ success, data }` envelope. */
const listAnswer = z.union([
  z.object({ data: listSchema }).transform((answer) => answer.data),
  listSchema,
]);

function unavailable(status?: number, cause?: unknown): AppError {
  return new AppError(CORE_ERRORS.unavailable, {
    details: { service: "buildbase", check: CHECK, ...(status === undefined ? {} : { status }) },
    ...(cause === undefined ? {} : { cause }),
  });
}

/** The BuildBase ids of every workspace the service session can see, in BuildBase's order. */
export async function listWorkspaces(
  server: Pick<BuildBaseServer, "serverUrl">,
  session: ServiceSession,
  fetchImpl: Fetch,
): Promise<string[]> {
  const url = `${server.serverUrl.replace(/\/+$/, "")}/api/v1/public/workspaces`;
  let response: Response;
  try {
    response = await fetchImpl(url, { headers: { "x-session-id": session.sessionId } });
  } catch (error) {
    throw unavailable(undefined, error);
  }
  if (response.status === STATUS_UNAUTHORIZED) forgetServiceSessions();
  if (!response.ok) throw unavailable(response.status);
  const parsed = listAnswer.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unavailable(response.status);
  return parsed.data.map((workspace) => workspace._id);
}

/** The organisation's workspaces on the running Worker, read with the service session. */
export async function listOrgWorkspaces(
  env: WorkerBindings,
  logger: Logger,
  fetchImpl?: Fetch,
): Promise<string[]> {
  const send = fetchImpl ?? correlatedFetch(logger.correlationId);
  const facade = buildBaseOf(env, logger, send);
  const server = await facade.server();
  return listWorkspaces(server, await facade.serviceSession(), send);
}
