/**
 * What a skill knows about the workspace (CR-181): its company details,
 * offers and personas with their calibration marks, read through the API's
 * routes as the person, so a skill never holds more than they may see.
 * Nothing is stored: each load reads the settings as they are now. What
 * changes by the hour (results, counts, company lists) is left out, because a
 * skill's digest names its exact text; the skill names the tools to read it.
 */
import { MCP_SKILL_ITEMS_MAX } from "@ce/core/constants";
import type { z } from "zod";
import { offerPageSchema, offerSchema } from "../../features/offers/http/schemas.ts";
import { goalPageSchema } from "../../features/goals/http/schemas.ts";
import { personaPageSchema, personaSchema } from "../../features/personas/http/schemas.ts";
import { calibrationSchema } from "../../features/review/http/schemas.ts";
import { ownSignalPageSchema } from "../../features/site-signals/own/http/schemas.ts";
import { part } from "../tools/status.ts";
import type { WorkspaceApi } from "../workspace-api.ts";

export type SkillOffer = z.output<typeof offerSchema>;
/** The signals the workspace defined (CR-180), by the id a persona's rules name. */
export type OwnSignals = ReadonlyMap<string, z.output<typeof ownSignalPageSchema>["items"][number]>;

/** The workspace's goals (CR-255) by key, archived ones too, as offers keep them. */
export type SkillGoals = ReadonlyMap<string, z.output<typeof goalPageSchema>["items"][number]>;

/** A company a person marked in calibration: the best example of what fits. */
export interface MarkedCompany {
  readonly name: string;
  readonly domain: string | null;
  readonly mark: "fit" | "not_fit";
}

export interface SkillPersona {
  readonly persona: z.output<typeof personaSchema>;
  /** The offer it is for, whole; null when it names none that can be read. */
  readonly offer: SkillOffer | null;
  readonly marked: readonly MarkedCompany[];
}

export interface WorkspaceProfile {
  /** From the company details setting; null when blank or not the person's to read. */
  readonly company: { readonly name: string | null; readonly website: string | null };
  readonly goals: SkillGoals;
  readonly offers: readonly SkillOffer[];
  readonly moreOffers: boolean;
  readonly personas: readonly SkillPersona[];
  readonly morePersonas: boolean;
  readonly ownSignals: OwnSignals;
}

const textOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

async function companyOf(api: WorkspaceApi): Promise<WorkspaceProfile["company"]> {
  const answer = await part(api.get("/v1/settings/company_details"));
  const setting = answer?.["setting"] as { value?: Record<string, unknown> } | undefined;
  return { name: textOf(setting?.value?.["name"]), website: textOf(setting?.value?.["website"]) };
}

async function ownSignalsOf(api: WorkspaceApi): Promise<OwnSignals> {
  const page = await part(api.get("/v1/site-signals"));
  const items = page === null ? [] : ownSignalPageSchema.parse(page).items;
  return new Map(items.map((signal) => [signal.id, signal]));
}

async function goalsOf(api: WorkspaceApi): Promise<SkillGoals> {
  const pages = await Promise.all([
    part(api.get("/v1/goals")),
    part(api.get("/v1/goals?archived=true")),
  ]);
  const items = pages.flatMap((page) => (page === null ? [] : goalPageSchema.parse(page).items));
  return new Map(items.map((goal) => [goal.key, goal]));
}

type PersonaRead = Omit<SkillPersona, "offer">;

async function personaOf(api: WorkspaceApi, id: string): Promise<PersonaRead> {
  const [persona, calibration] = await Promise.all([
    api.get(`/v1/personas/${id}`),
    part(api.get(`/v1/personas/${id}/calibration`)),
  ]);
  const sample =
    calibration === null ? [] : (calibrationSchema.parse(calibration).calibration?.sample ?? []);
  return {
    persona: personaSchema.parse(persona),
    marked: sample.flatMap(({ name, domain, mark }) =>
      mark === null ? [] : [{ name, domain, mark }],
    ),
  };
}

/** Each persona with its offer, also one that is not among the newest: a persona's file says all about it. */
async function withOffers(
  api: WorkspaceApi,
  personas: readonly PersonaRead[],
  offers: readonly SkillOffer[],
): Promise<SkillPersona[]> {
  const known = new Map(offers.map((offer) => [offer.id, offer]));
  const missing = new Set(personas.flatMap(({ persona }) => persona.offer?.id ?? []));
  for (const id of known.keys()) missing.delete(id);
  await Promise.all(
    [...missing].map(async (id) => {
      const answer = await part(api.get(`/v1/offers/${id}`));
      if (answer !== null) known.set(id, offerSchema.parse(answer));
    }),
  );
  return personas.map((each) => ({
    ...each,
    offer: known.get(each.persona.offer?.id ?? "") ?? null,
  }));
}

/**
 * The workspace's profile now, at most MCP_SKILL_ITEMS_MAX offers and
 * personas of it. A persona asked for by id that is not among them is read too.
 */
export async function readProfile(
  api: WorkspaceApi,
  personaId?: string,
): Promise<WorkspaceProfile> {
  const [company, ownSignals, goals, offerList, personaList] = await Promise.all([
    companyOf(api),
    ownSignalsOf(api),
    goalsOf(api),
    api.get("/v1/offers").then((page) => offerPageSchema.parse(page)),
    api.get("/v1/personas").then((page) => personaPageSchema.parse(page)),
  ]);
  const [offers, personas] = await Promise.all([
    Promise.all(
      offerList.items
        .slice(0, MCP_SKILL_ITEMS_MAX)
        .map(async ({ id }) => offerSchema.parse(await api.get(`/v1/offers/${id}`))),
    ),
    Promise.all(
      personaList.items.slice(0, MCP_SKILL_ITEMS_MAX).map(({ id }) => personaOf(api, id)),
    ),
  ]);
  if (personaId !== undefined && !personas.some(({ persona }) => persona.id === personaId)) {
    const asked = await part(personaOf(api, personaId));
    if (asked !== null) personas.push(asked);
  }
  return {
    company,
    ownSignals,
    goals,
    offers,
    moreOffers: offerList.items.length > offers.length || offerList.nextCursor !== null,
    personas: await withOffers(api, personas, offers),
    morePersonas: personaList.items.length > personas.length || personaList.nextCursor !== null,
  };
}
