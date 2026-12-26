/**
 * Who sees a persona (AC-F034-4): its owner always; everyone in the workspace
 * once it is shared; nobody else, admins included (a persona's content is
 * not private like a mailbox's, but a personal one is its owner's alone).
 * Someone who may not see a persona is told it does not exist.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  eq,
  inJsonList,
  isNotNull,
  isNull,
  personas,
  resourceScopes,
  type Database,
} from "@ce/db";
import {
  accessTo,
  findResource,
  visibleResources,
  type ResourceRow,
  type ScopedResource,
  type Viewer,
} from "../../platform/ownership/index.ts";
import { PERSONA_ERRORS } from "./errors.ts";
import { PERSONA_RESOURCE } from "./model.ts";
import { personasById, type PersonaRow } from "./store.ts";
import type { ListRead, Page } from "../../http/lists/index.ts";

/** The member asking: their workspace and BuildBase user id. */
export interface PersonaViewer {
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
}

function viewerOf(member: PersonaViewer): Viewer {
  return { ...member, isAdmin: false, adminsReadPrivateContent: false };
}

/** The personas among `ids` the member may see, read in one query (CR-123, PERF-10). */
export async function visiblePersonaIdsIn(
  db: Database,
  member: PersonaViewer,
  ids: readonly string[],
): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Set();
  const rows = await db.forWorkspace(member.workspaceId).select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, PERSONA_RESOURCE),
      inJsonList(resourceScopes.resourceId, unique),
    ),
  });
  const viewer = viewerOf(member);
  return new Set(rows.filter((row) => accessTo(row, viewer) !== null).map((row) => row.resourceId));
}

/** The persona's ownership row, when `member` may see it; else 404 `persona.not_found`. */
export async function visibleScope(
  db: Database,
  member: PersonaViewer,
  personaId: string,
): Promise<ResourceRow> {
  const row = await findResource(db, member.workspaceId, {
    resourceType: PERSONA_RESOURCE,
    resourceId: personaId,
  });
  if (row === null || accessTo(row, viewerOf(member)) === null)
    throw new AppError(PERSONA_ERRORS.notFound);
  return row;
}

export interface VisiblePersona {
  readonly persona: PersonaRow;
  readonly scope: ScopedResource;
}

/** One page of the personas `member` may see, by id: the archived ones, or the others (CR-123, FLOW-9). */
export async function visiblePersonas(
  db: Database,
  member: PersonaViewer,
  read: ListRead<string>,
  archived: boolean,
): Promise<Page<VisiblePersona, string>> {
  const workspace = db.forWorkspace(member.workspaceId);
  const { items, ...next } = await visibleResources(db, viewerOf(member), {
    type: PERSONA_RESOURCE,
    read,
    // Asked with the page, not after it, so that a page is only short at the end.
    where: workspace.exists(
      personas,
      and(
        eq(personas.id, resourceScopes.resourceId),
        archived ? isNotNull(personas.archivedAt) : isNull(personas.archivedAt),
      ),
    ),
  });
  const found = await personasById(
    workspace,
    items.map((item) => item.resourceId),
  );
  const byId = new Map(found.map((row) => [row.id, row]));
  const rows = items.flatMap((scope) => {
    const persona = byId.get(scope.resourceId);
    return persona === undefined ? [] : [{ persona, scope }];
  });
  return { rows, ...next };
}
