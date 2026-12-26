/**
 * Research beyond calibration (CR-121): how many companies wait for
 * research for a persona and how its latest request is going, and asking
 * for research, through `/v1/personas/{id}/research` as the person. Each
 * research run costs credits in hosted mode; none sends email: what
 * research finds waits in the review queue for a person.
 */
import { RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const personaId = z
  .string()
  .regex(idPattern("prs"))
  .describe("The persona's id, from list_personas.");

export const getPersonaResearchTool = defineOutreachTool({
  name: "get_persona_research",
  title: "Read a persona's research progress",
  description:
    "Says how many companies still wait for research for a persona's current version, and how its latest research request is going: each company queued, running, researched, failed or skipped, with why.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, personaId }),
  run: ({ personaId: id }, api) => api.get(`/v1/personas/${id}/research`),
});

export const researchCompaniesTool = defineOutreachTool({
  name: "research_companies",
  title: "Research companies for a persona",
  description: `Researches companies for a persona's current version: the ones named, or every company that still waits (newest first), at most ${String(RESEARCH_BATCH_MAX_COMPANIES)} a request; with \`untilDone\` it goes on with the next ones until none waits. Companies on the do-not-contact list, with a run going or researched already are skipped with the reason. Runs start a few at a time; each costs credits in hosted mode, and the request stops when credits run out. Follow it with get_persona_research. Sends no email: what research finds waits in the review queue for a person.`,
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    personaId,
    companyIds: z
      .array(z.string().regex(idPattern("co")))
      .min(1)
      .max(RESEARCH_BATCH_MAX_COMPANIES)
      .optional()
      .describe("The companies to research, from list_companies; every waiting one when left out."),
    untilDone: z
      .boolean()
      .optional()
      .describe("Go on until no company waits, without `companyIds`. Ask the person first."),
  }),
  run: async ({ personaId: id, companyIds, untilDone }, api) =>
    linked(
      await api.send("POST", `/v1/personas/${id}/research`, {
        ...(companyIds && { companyIds }),
        ...(untilDone && { untilDone }),
      }),
      api.appUrl(APP_PATHS.persona(id)),
    ),
});
