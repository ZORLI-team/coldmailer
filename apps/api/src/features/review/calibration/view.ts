/**
 * A persona's calibration as its screen shows it (AC-F041-2): each sample
 * company with what research found (its brief, or why it is not done) and
 * what fit scoring decided, the person's mark, how many are rated, and the
 * persona's open proposed changes (from marks and review rejections).
 */
import { and, calibrationMarks, eq, type Database, inJsonList } from "@ce/db";
import { personaDefinition } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { changeOf } from "../proposals/decide.ts";
import { proposalsOf } from "../proposals/store.ts";
import { briefsOf, companiesById, fitsOf } from "../store.ts";
import { calibrationOf } from "./marks.ts";

export async function calibrationView(db: Database, member: PersonaViewer, personaId: string) {
  const definition = await personaDefinition(db, member, personaId);
  const workspace = db.forWorkspace(member.workspaceId);
  const [calibration, proposals] = await Promise.all([
    calibrationOf(workspace, personaId),
    proposalsOf(workspace, personaId),
  ]);
  const ids = calibration?.companyIds ?? [];
  const [companies, briefs, fits, marks] = await Promise.all([
    companiesById(workspace, ids),
    briefsOf(workspace, ids, personaId),
    fitsOf(workspace, ids, personaId),
    ids.length === 0
      ? []
      : workspace.select(calibrationMarks, {
          where: and(
            eq(calibrationMarks.personaId, personaId),
            inJsonList(calibrationMarks.companyId, ids),
          ),
        }),
  ]);
  const company = new Map(companies.map((row) => [row.id, row]));
  const brief = new Map(briefs.map((row) => [row.companyId, row]));
  const fit = new Map(fits.map((row) => [row.companyId, row]));
  const mark = new Map(marks.map((row) => [row.companyId, row.mark]));
  const sample = ids.map((id) => {
    const research = brief.get(id);
    const scored = fit.get(id);
    return {
      companyId: id,
      name: company.get(id)?.name ?? company.get(id)?.domain ?? id,
      domain: company.get(id)?.domain ?? null,
      research: research === undefined ? null : research.status,
      brief: research?.brief ?? null,
      fit:
        scored === undefined || scored.runId !== research?.runId
          ? null
          : { status: scored.status, score: scored.score, reason: scored.reason },
      mark: mark.get(id) ?? null,
    };
  });
  return {
    personaId,
    personaVersion: definition.persona.version,
    calibration:
      calibration === null
        ? null
        : {
            personaVersion: calibration.personaVersion,
            startedAt: calibration.startedAt,
            rated: sample.filter((each) => each.mark !== null).length,
            sample,
          },
    proposals: proposals.flatMap((row) => {
      const change = changeOf(row);
      return row.status !== "open" || change === null
        ? []
        : [{ key: row.key, kind: change.kind, value: change.value, signals: row.signals }];
    }),
  };
}

export type CalibrationView = Awaited<ReturnType<typeof calibrationView>>;
