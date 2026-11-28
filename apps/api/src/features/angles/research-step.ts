/**
 * Angle writing as a step of the research run (F-040; the `write angles`
 * step in `workflows/research/steps.ts`, after `find contacts` and before
 * `save`): for a company fit scoring accepted in this run, one angle per
 * contact of the company (at most MAX_CONTACTS_PER_COMPANY), from the
 * run's evidence, which `save` stores as it is in the same run (the ids
 * are `<company>/research/<run>/evidence/<rank>`; every snippet was checked
 * against the stored page by `extract`). Thin research, or research with
 * no evidence, gets no angle: a person reviews it first. Each contact's
 * row and `angle.drafted` commit together, so a step the Workflow runs
 * again skips the contacts already written.
 */
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { and, asc, companies, contacts, eq, personaVersions } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { KeptEvidence } from "../../workflows/research/extract/evidence.ts";
import type { ResearchContext } from "../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import { evidenceId } from "../../workflows/research/source.ts";
import { attributesLayerOf } from "../attributes/index.ts";
import { fitOf } from "../fit/index.ts";
import { sendingPolicy } from "../send/index.ts";
import type { AngleContext } from "./context.ts";
import { labelled } from "./context.ts";
import { angleDrafted } from "./events.ts";
import { offerContext } from "./offer.ts";
import { angleFieldsOf, angleFor, insertAngleQuery, outcomeOf, type AngleBase } from "./store.ts";
import { DEFAULT_FIRST_EMAIL, dataValuesOf } from "./template.ts";
import { writeAngle } from "./write.ts";

/** What research found in this run, as the step hands it on. */
export interface RunFindings {
  /** The run's number (`research_briefs.run`). */
  readonly run: number;
  readonly thin: boolean;
  readonly brief: string | null;
  readonly evidence: readonly KeptEvidence[];
}

export interface AngleSummary {
  readonly written: number;
  readonly ready: number;
}

async function runInputs(research: ResearchContext, params: ResearchRunParams) {
  const workspace = research.runtime.db.forWorkspace(params.workspaceId);
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, params.companyId),
    limit: 1,
  });
  const [version] = await workspace.select(personaVersions, {
    where: and(
      eq(personaVersions.personaId, params.personaId),
      eq(personaVersions.version, params.personaVersion),
    ),
    limit: 1,
  });
  const people = await workspace.select(contacts, {
    where: eq(contacts.companyId, params.companyId),
    orderBy: [asc(contacts.id)],
    limit: MAX_CONTACTS_PER_COMPANY,
  });
  return { workspace, company, version, people };
}

export async function writeAnglesInRun(
  research: ResearchContext,
  params: ResearchRunParams,
  found: RunFindings,
): Promise<AngleSummary | null> {
  const { runtime, logger } = research;
  if (found.thin || found.evidence.length === 0) return null;
  const fit = await fitOf(runtime.db.forWorkspace(params.workspaceId), params.companyId);
  if (fit?.runId !== params.runId || fit.status !== "accepted") {
    logger.info("angles not written: fit not accepted", { runId: params.runId });
    return null;
  }
  const { workspace, company, version, people } = await runInputs(research, params);
  if (company === undefined || version === undefined) return null;
  const offer = await offerContext(workspace, version.offerId);
  const { lint } = await sendingPolicy(runtime, logger, params.workspaceId);
  const evidence = labelled(
    "E",
    found.evidence.map((item) => ({
      id: evidenceId(params.companyId, found.run, item.rank),
      text: item.snippet,
      url: item.sourceUrl,
      title: item.pageTitle,
    })),
  );
  const summary = { written: 0, ready: 0 };
  for (const person of people) {
    if ((await angleFor(workspace, person.id, params.runId)) !== null) continue;
    const context: AngleContext = {
      persona: { name: version.name, pains: version.pains.values, signals: version.signals.values },
      offer: offer?.context ?? null,
      company: { name: company.name ?? company.domain, brief: found.brief },
      contact: { name: person.name, title: person.title },
      evidence,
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
    const writing = await writeAngle(
      research.runner,
      {
        workspaceId: params.workspaceId,
        scope: params.actor === null ? {} : { memberId: params.actor },
        actor: params.actor,
        correlationId: params.correlationId,
      },
      context,
    );
    const base: AngleBase = {
      contactId: person.id,
      companyId: params.companyId,
      runId: params.runId,
      personaId: params.personaId,
      personaVersion: params.personaVersion,
      offerId: offer?.offerId ?? null,
      offerVersion: offer?.version ?? null,
      template: context.template,
    };
    const fields = angleFieldsOf(base, writing, runtime.now());
    const outcome = outcomeOf(writing);
    await commitAndDispatch(
      runtime,
      workspace.unitOfWork().add(insertAngleQuery(workspace, fields)),
      [
        angleDrafted(
          { ...runtime, actor: params.actor, correlationId: params.correlationId },
          params.workspaceId,
          { ...base, ...outcome, attempts: fields.attempts, failedChecks: outcome.checks },
        ),
      ],
      logger,
    );
    summary.written += 1;
    if (outcome.status === "ready") summary.ready += 1;
    logger.info("angle written", {
      runId: params.runId,
      contactId: person.id,
      status: outcome.status,
      attempts: fields.attempts,
    });
  }
  return summary;
}
