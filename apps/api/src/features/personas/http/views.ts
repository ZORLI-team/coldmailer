/** How personas are answered (F-034). */
import type { z } from "@hono/zod-openapi";
import type { ScopedResource } from "../../../platform/ownership/index.ts";
import { NO_MUST_HAVES, NO_SITE_SIGNALS, SENIORITY_LEVELS, type SeniorityLevel } from "../model.ts";
import type { PersonaRow } from "../store.ts";
import type { PersonaDefinition } from "../versions.ts";
import type { personaSchema, personaSummarySchema } from "./schemas.ts";

const isLevel = (value: string): value is SeniorityLevel =>
  (SENIORITY_LEVELS as readonly string[]).includes(value);

const shared = (scope: string) =>
  scope === "shared" ? ("shared" as const) : ("personal" as const);

export function personaView(
  { persona, content, offerName, scope, ownerId }: PersonaDefinition,
  userId: string,
): z.infer<typeof personaSchema> {
  return {
    id: persona.id,
    version: persona.version,
    contentVersion: content.version,
    name: content.name,
    offer: content.offerId === null ? null : { id: content.offerId, name: offerName },
    titles: content.titles,
    seniority: { values: content.seniority.values.filter(isLevel), why: content.seniority.why },
    companies: content.companies,
    signals: content.signals,
    keywords: content.keywords,
    negatives: content.negatives,
    pains: content.pains,
    disqualifiers: content.disqualifiers,
    research: content.research,
    siteSignals: content.siteSignals ?? NO_SITE_SIGNALS,
    mustHaves: content.mustHaves ?? NO_MUST_HAVES,
    untitled: content.untitled ?? false,
    scope: shared(scope),
    mine: ownerId === userId,
    savedBy: content.savedBy,
    savedAt: content.createdAt,
    createdAt: persona.createdAt,
    ...(persona.archivedAt === null ? {} : { archivedAt: persona.archivedAt }),
  };
}

export function personaSummary(
  persona: PersonaRow,
  scope: ScopedResource,
  offerName: string | null,
  userId: string,
): z.infer<typeof personaSummarySchema> {
  return {
    id: persona.id,
    name: persona.name,
    version: persona.version,
    offer: persona.offerId === null ? null : { id: persona.offerId, name: offerName },
    scope: shared(scope.scope),
    mine: scope.ownerId === userId,
    updatedAt: persona.updatedAt,
    ...(persona.archivedAt === null ? {} : { archivedAt: persona.archivedAt }),
  };
}
