/**
 * The organisation's workspaces as BuildBase lists them (T-078): the SDK's
 * `getWorkspaces()` route, `GET /api/v1/public/workspaces`, called with the
 * service credential (AC-F011-3: the org API token as the Bearer), never with
 * a person's session. The real server answers 401 to an org token on this
 * route (checked 2026-11-16); the route that lists every workspace with an
 * org token is CR-009's open question, so this is proved against the fake.
 *
 * The answer is parsed with zod; only the workspace ids are kept. A 401 is
 * `buildbase.api_token_refused` (permanent; the cached token is forgotten).
 * No answer, another refusal, a 5xx or an answer we cannot read is
 * `dependency.unavailable`. Nothing is logged here.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import type { BuildBaseServer } from "./http.ts";
import { serviceCallRefused, serviceHeaders, type ServiceSession } from "./service-session.ts";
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

/** The BuildBase ids of every workspace the service credential can see, in BuildBase's order. */
export async function listWorkspaces(
  server: Pick<BuildBaseServer, "serverUrl">,
  session: ServiceSession,
  fetchImpl: Fetch,
): Promise<string[]> {
  const url = `${server.serverUrl.replace(/\/+$/, "")}/api/v1/public/workspaces`;
  let response: Response;
  try {
    response = await fetchImpl(url, { headers: serviceHeaders(session) });
  } catch (error) {
    throw unavailable(undefined, error);
  }
  if (response.status === STATUS_UNAUTHORIZED) throw serviceCallRefused(CHECK, response.status);
  if (!response.ok) throw unavailable(response.status);
  const parsed = listAnswer.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unavailable(response.status);
  return parsed.data.map((workspace) => workspace._id);
}

/** The organisation's workspaces on the running Worker, read with the service credential. */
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
