/**
 * What a member may do in a workspace, as BuildBase resolves it
 * (`BuildBase().withSession(id).workspace.permissions`, CR-116): the
 * organisation's own permission keys (ours, listed in docs/permissions.md by
 * T-015) the member holds, with BuildBase's platform keys (`workspace:*`)
 * left out, since BuildBase enforces those itself.
 */
import type { BuildBasePermissions } from "./http.ts";

const PLATFORM_PREFIX = "workspace:";

export interface MemberAccess {
  /** The member's role, or null when they are not a member. */
  role: string | null;
  isOwner: boolean;
  /** Our permission keys the member holds, sorted. */
  permissions: string[];
}

export const NO_ACCESS: MemberAccess = Object.freeze({
  role: null,
  isOwner: false,
  permissions: [],
});

/** Our part of BuildBase's answer; null (not theirs to see) holds nothing. */
export function memberAccess(answer: BuildBasePermissions | null): MemberAccess {
  if (answer === null) return NO_ACCESS;
  const permissions = [...new Set(answer.permissions)]
    .filter((key) => !key.startsWith(PLATFORM_PREFIX))
    .sort();
  return { role: answer.role, isOwner: answer.isOwner, permissions };
}
