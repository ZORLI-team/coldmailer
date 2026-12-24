/**
 * What one research run is started with (F-037): one company, one persona
 * version, the run's own `cor_` id (its Workflow instance id and the brief's
 * `runId`), who started it and the correlation id of the request or event
 * that did (AC-F006-1).
 */
import { idSchema } from "@ce/core/ids";
import { z } from "zod";

export const researchRunParamsSchema = z.strictObject({
  workspaceId: idSchema("ws"),
  companyId: idSchema("co"),
  personaId: idSchema("prs"),
  personaVersion: z.number().int().positive(),
  runId: idSchema("cor"),
  /** BuildBase user id of who started it, or null for the system. */
  actor: z.string().min(1).max(200).nullable(),
  correlationId: z.string().min(1).max(200),
  /** Set when an agent did the research (CR-185): the version its task ended at. The run goes on from its answers. */
  finish: z.number().int().positive().optional(),
});
export type ResearchRunParams = z.infer<typeof researchRunParamsSchema>;
