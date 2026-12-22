/**
 * The names of our own team (CR-130): a reply that names someone on the
 * workspace's team ("loop in Priya", when Priya is the founder who wrote to
 * them) introduces no one at the company, so that name is never kept as
 * pending. Members live in BuildBase, so they are read as CR-128's member
 * check reads them: the workspace's users as BuildBase lists them
 * (`users.list`), here with the service credential, as background work is.
 *
 * Read only when a reply names someone no contact matches. When BuildBase
 * cannot be read, the name is kept as before (a person can remove it on
 * the account) and a warning is logged, so a slow BuildBase never holds
 * up the inbox.
 */
import { AppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { workerEnv } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { correlatedFetch } from "../../observability/index.ts";
import { buildBaseOf, createBuildBaseHttp } from "../../platform/buildbase/index.ts";
import { workspaceRecord } from "../../platform/provisioning/records.ts";

/** The names of the workspace's members, as BuildBase gives them. */
export type TeamNames = (workspaceId: string, logger: Logger) => Promise<readonly string[]>;

/** The workspace's members' names from BuildBase, with the service credential. */
export const buildBaseTeamNames: TeamNames = async (workspaceId, logger) => {
  const env = await workerEnv();
  const runtime = createEventRuntime(env);
  const stored = await workspaceRecord(runtime.db, parseId(workspaceId, "ws"));
  if (stored === null) return [];
  const send = correlatedFetch(logger.correlationId);
  const facade = buildBaseOf(env, logger, send);
  const http = createBuildBaseHttp(await facade.server(), send);
  const members = await http.members(
    await facade.serviceSession(),
    stored.record.buildBaseWorkspaceId,
  );
  return (members ?? []).flatMap((member) => (member.name === null ? [] : [member.name]));
};

let source: TeamNames = buildBaseTeamNames;

/** Replaces where team names are read; answers the previous source. Tests only. */
export function setTeamNames(next: TeamNames): TeamNames {
  const previous = source;
  source = next;
  return previous;
}

/** The team's names, or none (logged) when they cannot be read. */
export async function teamNamesOf(workspaceId: string, logger: Logger): Promise<readonly string[]> {
  try {
    return await source(workspaceId, logger);
  } catch (error) {
    const code = error instanceof AppError ? error.code : "unknown";
    logger.warn("team names not read; names given are kept", { code });
    return [];
  }
}

/** The team's names, or null (logged) when they cannot be read: re-reading old memory (CR-131). */
export async function teamNamesOrNull(
  workspaceId: string,
  logger: Logger,
): Promise<readonly string[] | null> {
  try {
    return await source(workspaceId, logger);
  } catch (error) {
    const code = error instanceof AppError ? error.code : "unknown";
    logger.warn("team names not read; introductions are left as they are", { code });
    return null;
  }
}
