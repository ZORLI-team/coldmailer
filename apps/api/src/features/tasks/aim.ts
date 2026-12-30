/**
 * What the offer behind a research run wants (CR-254), for the tasks done
 * for that run: the words of their forms and guides follow it (CR-262).
 */
import { PLAIN_AIM, type OfferAim } from "@ce/core/offers";
import type { Id } from "@ce/core/ids";
import { offerOfPersona } from "../angles/index.ts";
import type { TaskRow } from "./context.ts";
import type { WorkContext } from "./replies/material.ts";
import { briefOfTask, personaOf } from "./research/asks.ts";

export async function aimOfRun(
  context: WorkContext,
  task: Pick<TaskRow, "companyId" | "runId">,
): Promise<OfferAim> {
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (brief === null || persona === null) return PLAIN_AIM;
  const offer = await offerOfPersona(
    context,
    { workspaceId: context.workspaceId, personaId: brief.personaId as Id<"prs"> },
    persona.offerId,
  );
  return offer?.context.aim ?? PLAIN_AIM;
}
