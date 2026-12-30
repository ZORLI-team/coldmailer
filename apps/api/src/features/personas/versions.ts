/**
 * Creating personas and saving new versions (AC-F034-1, AC-F034-2). A
 * persona is personal (seen by its owner only) or shared with the workspace
 * from the moment it is created (AC-F034-4); its ownership row is written in
 * the same batch. An edit never changes a saved version: it writes the next
 * one and moves the persona to it, so a version a campaign uses (T-053)
 * stays as it was. Two edits of the same version race on the versions'
 * unique index; the second is told the version changed.
 */
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  eq,
  personaVersions,
  personas,
  type Database,
  type ResourceScope,
  type ScopedRepository,
} from "@ce/db";
import { claimResource } from "../../platform/ownership/index.ts";
import { assertOwnSignals } from "../site-signals/index.ts";
import { PERSONA_ERRORS } from "./errors.ts";
import { PERSONA_RESOURCE, type ListPart, type PersonaContent } from "./model.ts";
import {
  findPersona,
  offerNames,
  versionOf,
  type PersonaRow,
  type PersonaVersionRow,
} from "./store.ts";
import { visibleScope, type PersonaViewer } from "./visible.ts";

export interface PersonaDefinition {
  readonly persona: PersonaRow;
  /** The version shown: the current one unless another was asked for. */
  readonly content: PersonaVersionRow;
  /** The shown version's offer name, or null (no offer, or it is gone). */
  readonly offerName: string | null;
  readonly scope: ResourceScope;
  readonly ownerId: string | null;
}

export interface PersonaWriter {
  readonly db: Database;
  readonly newId: (prefix: "prs") => Id<"prs">;
}

const listOf = (part: ListPart) => ({ values: [...part.values], why: part.why });

function versionRow(personaId: string, version: number, content: PersonaContent, actor: string) {
  return {
    personaId,
    version,
    name: content.name,
    offerId: content.offerId,
    titles: listOf(content.titles),
    seniority: listOf(content.seniority),
    signals: listOf(content.signals),
    keywords: listOf(content.keywords),
    negatives: listOf(content.negatives),
    pains: listOf(content.pains),
    disqualifiers: listOf(content.disqualifiers),
    companies: {
      ...content.companies,
      industries: [...content.companies.industries],
      locations: [...content.companies.locations],
    },
    research: { ...content.research, pages: [...content.research.pages] },
    siteSignals:
      content.siteSignals === undefined
        ? null
        : {
            required: [...content.siteSignals.required],
            excluded: [...content.siteSignals.excluded],
            boosted: [...content.siteSignals.boosted],
            why: content.siteSignals.why,
          },
    mustHaves: content.mustHaves === undefined ? null : listOf(content.mustHaves),
    untitled: content.untitled ?? null,
    savedBy: actor,
  };
}

/** Refuses a rule on an own signal that is not in use here (CR-180, 422 `site_signal.unknown`). */
async function assertSignals(db: Database, workspaceId: Id<"ws">, content: PersonaContent) {
  const rules = content.siteSignals;
  if (rules === undefined) return;
  await assertOwnSignals(db.forWorkspace(workspaceId), [
    ...rules.required,
    ...rules.excluded,
    ...rules.boosted,
  ]);
}

/** Refuses an offer that is not in the workspace (422 `persona.offer_not_found`). */
async function assertOffer(db: Database, workspaceId: Id<"ws">, offerId: string | null) {
  if (offerId === null) return;
  const names = await offerNames(db.forWorkspace(workspaceId), [offerId]);
  if (!names.has(offerId))
    throw new AppError(PERSONA_ERRORS.offerNotFound, { details: { offerId } });
}

/** The content with what it leaves out from the version before: the site signal rules (CR-141), must-haves (CR-185) and people without a title (CR-255). */
async function withLeftOut(
  workspace: ScopedRepository,
  current: PersonaRow,
  content: PersonaContent,
): Promise<PersonaContent> {
  const previous = await versionOf(workspace, current.id, current.version);
  const siteSignals = content.siteSignals ?? previous?.siteSignals ?? undefined;
  const mustHaves = content.mustHaves ?? previous?.mustHaves ?? undefined;
  const untitled = content.untitled ?? previous?.untitled ?? undefined;
  return {
    ...content,
    ...(untitled === undefined ? {} : { untitled }),
    ...(siteSignals === undefined ? {} : { siteSignals }),
    ...(mustHaves === undefined ? {} : { mustHaves }),
  };
}

export async function createPersona(
  writer: PersonaWriter,
  member: PersonaViewer,
  input: { readonly content: PersonaContent; readonly scope: "personal" | "shared" },
): Promise<PersonaDefinition> {
  const { db } = writer;
  const { workspaceId, userId } = member;
  await assertOffer(db, workspaceId, input.content.offerId);
  await assertSignals(db, workspaceId, input.content);
  const id = writer.newId("prs");
  const workspace = db.forWorkspace(workspaceId);
  await db.batch([
    workspace.insert(personas, {
      id,
      name: input.content.name,
      version: 1,
      offerId: input.content.offerId,
      createdBy: userId,
      updatedBy: userId,
    }),
    workspace.insert(personaVersions, versionRow(id, 1, input.content, userId)),
    claimResource(db, workspaceId, {
      resourceType: PERSONA_RESOURCE,
      resourceId: id,
      ownerId: userId,
      scope: input.scope,
    }),
  ]);
  return await personaDefinition(db, member, id);
}

/** Saves `content` as the version after `basedOn`, which must be the current one. */
export async function savePersonaVersion(
  db: Database,
  member: PersonaViewer,
  personaId: string,
  input: { readonly content: PersonaContent; readonly basedOn: number },
): Promise<PersonaDefinition> {
  const { workspaceId, userId } = member;
  await visibleScope(db, member, personaId);
  const workspace = db.forWorkspace(workspaceId);
  const current = await findPersona(workspace, personaId);
  if (current === null) throw new AppError(PERSONA_ERRORS.notFound);
  if (current.version !== input.basedOn)
    throw new AppError(PERSONA_ERRORS.versionChanged, { details: { version: current.version } });
  await assertOffer(db, workspaceId, input.content.offerId);
  await assertSignals(db, workspaceId, input.content);
  const version = current.version + 1;
  const content = await withLeftOut(workspace, current, input.content);
  try {
    await db.batch([
      workspace.insert(personaVersions, versionRow(personaId, version, content, userId)),
      workspace.update(
        personas,
        { name: input.content.name, version, offerId: input.content.offerId, updatedBy: userId },
        and(eq(personas.id, personaId), eq(personas.version, input.basedOn)),
      ),
    ]);
  } catch (error) {
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(PERSONA_ERRORS.versionChanged, { cause: error });
    throw error;
  }
  return await personaDefinition(db, member, personaId);
}

/** The persona with the content of `version` (its current one by default), if `member` may see it. */
export async function personaDefinition(
  db: Database,
  member: PersonaViewer,
  personaId: string,
  version?: number,
): Promise<PersonaDefinition> {
  const scope = await visibleScope(db, member, personaId);
  const workspace = db.forWorkspace(member.workspaceId);
  const persona = await findPersona(workspace, personaId);
  if (persona === null) throw new AppError(PERSONA_ERRORS.notFound);
  const content = await versionOf(workspace, personaId, version ?? persona.version);
  if (content === null)
    throw new AppError(PERSONA_ERRORS.notFound, { details: { version: version ?? null } });
  const names = await offerNames(workspace, [content.offerId]);
  return {
    persona,
    content,
    offerName: content.offerId === null ? null : (names.get(content.offerId) ?? null),
    scope: scope.scope,
    ownerId: scope.ownerId,
  };
}
