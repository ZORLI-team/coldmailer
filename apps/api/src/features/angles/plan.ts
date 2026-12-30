/**
 * What the first emails of one research run are written from (F-040): the
 * persona, the offer, the run's evidence that may be cited, and for each
 * person the template with its data values and attributes. An
 * agent of the workspace writes from the plan (CR-185), and what it writes
 * is checked against it. When a campaign targets the persona (the one
 * an approval would enrol into), the plan takes its persona version and its
 * offer, so the first email sells what the campaign's replies will (CR-139).
 */
import { FIRST_EMAIL_FACT_FRESH_DAYS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { endOfDate } from "@ce/core/tasks";
import { MS_PER_DAY } from "@ce/core/time";
import { and, companies, eq, personaVersions, type contacts } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import type { KeptEvidence } from "../../workflows/research/extract/evidence.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import { signalLabelOf } from "../../workflows/research/signals.ts";
import { evidenceId } from "../../workflows/research/source.ts";
import { attributesLayerOf } from "../attributes/index.ts";
import { CAMPAIGN_ERRORS, campaignForPersona } from "../campaigns/index.ts";
import { fitOf } from "../fit/index.ts";
import { sendingPolicy } from "../send/index.ts";
import { citableSignals, mayCite } from "../site-signals/own/cite.ts";
import { labelled, type AngleContext } from "./context.ts";
import { offerContext, type OfferForAngle } from "./offer.ts";
import type { AngleBase } from "./store.ts";
import { dataValuesOf, DEFAULT_FIRST_EMAIL } from "./template.ts";

/** What research found in this run, as the step hands it on. */
export interface RunFindings {
  /** The run's number (`research_briefs.run`). */
  readonly run: number;
  readonly thin: boolean;
  readonly brief: string | null;
  readonly evidence: readonly KeptEvidence[];
  readonly guesses?: readonly string[];
}

export interface PlanContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
}

export type AngleRun = Omit<ResearchRunParams, "correlationId" | "finish">;
export type ContactRow = typeof contacts.$inferSelect;

export interface AnglePlan {
  contextFor(person: ContactRow): Promise<AngleContext>;
  baseFor(person: ContactRow): AngleBase;
}

const isOld = (happenedOn: string | null, now: number): boolean => {
  const end = happenedOn === null ? null : endOfDate(happenedOn);
  return end !== null && end < now - FIRST_EMAIL_FACT_FRESH_DAYS * MS_PER_DAY;
};

/** The campaign an approved angle of this persona would enrol into, or null when none targets it. */
async function receivingCampaign(
  { runtime }: PlanContext,
  run: Pick<AngleRun, "workspaceId" | "personaId">,
) {
  return await campaignForPersona(runtime.db, run.workspaceId, run.personaId, runtime.now()).catch(
    (error: unknown) => {
      if (isAppError(error) && error.code === CAMPAIGN_ERRORS.noCampaign.code) return null;
      throw error;
    },
  );
}

/** What is offered to the people of a persona: its campaign's offer, or else its own (CR-139, CR-254). */
export async function offerOfPersona(
  context: PlanContext,
  run: Pick<AngleRun, "workspaceId" | "personaId">,
  ownOfferId: string | null,
): Promise<OfferForAngle | null> {
  const campaign = await receivingCampaign(context, run);
  return await offerContext(
    context.runtime.db.forWorkspace(run.workspaceId),
    campaign?.offerId ?? ownOfferId,
  );
}

async function inputsOf(context: PlanContext, run: AngleRun) {
  const workspace = context.runtime.db.forWorkspace(run.workspaceId);
  const campaign = await receivingCampaign(context, run);
  const personaVersion = campaign?.personaVersion ?? run.personaVersion;
  const [[company], [version]] = await Promise.all([
    workspace.select(companies, { where: eq(companies.id, run.companyId), limit: 1 }),
    workspace.select(personaVersions, {
      where: and(
        eq(personaVersions.personaId, run.personaId),
        eq(personaVersions.version, personaVersion),
      ),
      limit: 1,
    }),
  ]);
  // A campaign without an offer of its own sells its persona's.
  const offerId = campaign?.offerId ?? version?.offerId ?? null;
  return { workspace, company, version, offerId };
}

/** Null for thin research, a company the run did not accept, or one that is gone. */
export async function anglePlanFor(
  context: PlanContext,
  params: AngleRun,
  found: RunFindings,
): Promise<AnglePlan | null> {
  const { runtime, logger } = context;
  if (found.thin || found.evidence.length === 0) return null;
  const fit = await fitOf(
    runtime.db.forWorkspace(params.workspaceId),
    params.companyId,
    params.personaId,
  );
  if (fit?.runId !== params.runId || fit.status !== "accepted") {
    logger.info("angles not written: fit not accepted", { runId: params.runId });
    return null;
  }
  const { workspace, company, version, offerId } = await inputsOf(context, params);
  if (company === undefined || version === undefined) return null;
  const offer = await offerContext(workspace, offerId);
  const { lint } = await sendingPolicy(runtime, logger, params.workspaceId);
  const ownNames = await citableSignals(workspace);
  const cited = found.evidence.filter((item) => mayCite(item.supports, ownNames));
  if (cited.length === 0) return null;
  const evidence = labelled(
    "E",
    cited.map((item) => ({
      id: evidenceId(params.companyId, found.run, item.rank),
      text: item.snippet,
      url: item.sourceUrl,
      title: item.pageTitle,
      signal: signalLabelOf(item.supports),
      ownSignal: ownNames.get(item.supports) ?? null,
      fact: item.fact ?? null,
      happenedOn: item.happenedOn ?? null,
      old: isOld(item.happenedOn ?? null, runtime.now()),
    })),
  );
  return Object.freeze({
    async contextFor(person: ContactRow): Promise<AngleContext> {
      return {
        persona: {
          name: version.name,
          pains: version.pains.values,
          signals: version.signals.values,
        },
        offer: offer?.context ?? null,
        company: { name: company.name ?? company.domain, brief: found.brief },
        contact: { name: person.name, title: person.title },
        evidence,
        guesses: found.guesses ?? [],
        template: DEFAULT_FIRST_EMAIL,
        data: dataValuesOf({ contact: person, company }),
        lint,
        // The sender is who started the research: no mailbox is chosen yet (CR-128).
        attributes: await attributesLayerOf(workspace, {
          companyId: params.companyId,
          contactId: person.id,
          memberId: params.actor,
        }),
      };
    },
    baseFor: (person: ContactRow): AngleBase => ({
      contactId: person.id,
      companyId: params.companyId,
      runId: params.runId,
      personaId: params.personaId,
      personaVersion: version.version,
      offerId: offer?.offerId ?? null,
      offerVersion: offer?.version ?? null,
      template: DEFAULT_FIRST_EMAIL,
    }),
  });
}
