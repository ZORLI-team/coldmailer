/**
 * The organisation's workspaces as BuildBase lists them (T-078): the SDK's
 * `BuildBase().withSession(id).workspace.list()` (`GET /api/v1/public/workspaces`)
 * on the service credential's session, the one the org API token was
 * exchanged for (AC-F011-3), never a person's. The real server refuses the
 * bare org token as a Bearer here (401, 2026-11-16) and answers the exchanged
 * session (200, checked 2026-11-21; CR-116). That session is the token
 * owner's, so the list is the workspaces BuildBase shows them.
 *
 * The answer is parsed with zod; only the workspace ids are kept. A 401 is
 * `buildbase.api_token_refused` (permanent; the cached token is forgotten).
 * No answer, another refusal, a 5xx or an answer we cannot read is
 * `dependency.unavailable`. Nothing is logged here.
 */
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import {
  buildBaseClient,
  enveloped,
  parsed,
  statusOf,
  unavailable,
  type BuildBaseServer,
} from "./http.ts";
import { serviceCallRefused, type ServiceSession } from "./service-session.ts";
import { buildBaseOf } from "./worker.ts";

const STATUS_UNAUTHORIZED = 401;
const CHECK = "workspace_list";

/** BuildBase answers the bare list or a `{ success, data }` envelope. */
const listAnswer = enveloped(z.array(z.object({ _id: z.string().min(1) })));

/** The BuildBase ids of every workspace the service credential can see, in BuildBase's order. */
export async function listWorkspaces(
  server: Pick<BuildBaseServer, "serverUrl" | "orgId">,
  session: ServiceSession,
  fetchImpl: Fetch,
): Promise<string[]> {
  let answer: unknown;
  try {
    answer = await buildBaseClient(server, fetchImpl)
      .withSession(session.sessionId)
      .workspace.list();
  } catch (error) {
    const status = statusOf(error);
    if (status === STATUS_UNAUTHORIZED) throw serviceCallRefused(CHECK, status);
    throw unavailable(CHECK, status, error);
  }
  return parsed(CHECK, answer, listAnswer).map((workspace) => workspace._id);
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
