/**
 * Who a member value may be set on (CR-128): a member of the workspace, as
 * BuildBase lists them (`GET /workspaces/{id}/users`, the SDK's
 * `users.list`, which BuildBase's `list_workspace_users` reads too), read
 * with the caller's session in the workspace the request names, and its
 * creator. Members live in BuildBase, so there is no row to look up. The
 * caller is a member already, so setting your own value asks nothing.
 */
import { AppError } from "@ce/core/errors";
import type { Context } from "hono";
import { currentSession, facadeFor } from "../../../http/routes/auth/current.ts";
import type { AppEnv } from "../../../http/types.ts";
import { correlatedFetch } from "../../../observability/index.ts";
import {
  BUILDBASE_ERRORS,
  createBuildBaseHttp,
  WORKSPACE_HEADER,
} from "../../../platform/buildbase/index.ts";
import { ATTRIBUTE_ERRORS } from "../errors.ts";

/** The user ids of the workspace's members, as the request's caller sees them. */
export type MemberDirectory = (c: Context<AppEnv>) => Promise<readonly string[]>;

/** The workspace's members as BuildBase lists them, with its creator. */
export const buildBaseMembers: MemberDirectory = async (c) => {
  const session = await currentSession(c);
  const workspace = c.req.header(WORKSPACE_HEADER)?.trim();
  if (workspace === undefined || workspace === "")
    throw new AppError(BUILDBASE_ERRORS.workspaceRequired);
  const http = createBuildBaseHttp(
    await facadeFor(c).server(),
    correlatedFetch(c.get("correlationId")),
  );
  const [members, found] = await Promise.all([
    http.members(session.sessionId, workspace),
    http.workspace(session.sessionId, workspace),
  ]);
  const ids = (members ?? []).map((member) => member.user);
  const creator = found?.createdBy;
  return creator === undefined || creator === null ? ids : [creator, ...ids];
};

let directory: MemberDirectory = buildBaseMembers;

/** Replaces where members are read; answers the previous directory. Tests only. */
export function setMemberDirectory(next: MemberDirectory): MemberDirectory {
  const previous = directory;
  directory = next;
  return previous;
}

/** Refuses a member id that is not a member of the workspace (`attribute.member_not_found`, 404). */
export async function checkMember(
  c: Context<AppEnv>,
  memberId: string,
  callerId: string,
): Promise<void> {
  if (memberId === callerId) return;
  if (!(await directory(c)).includes(memberId))
    throw new AppError(ATTRIBUTE_ERRORS.memberNotFound, { details: { memberId } });
}
