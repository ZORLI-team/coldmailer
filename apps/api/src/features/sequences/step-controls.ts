/**
 * Carrying a sequence's step tracking controls to its next version
 * (CR-139). Controls belong to one version's step, so a new version that
 * moves, adds or removes steps never hands one step's switches to another.
 * Each new step takes the controls of the old step with the same words,
 * wherever it was; when the version keeps its number of steps, a step whose
 * words changed takes the controls of the step it replaces. A step with
 * neither follows its campaign and the workspace.
 */
import type { Id } from "@ce/core/ids";
import { and, eq, trackingControls, type Database, type Row, type ScopedQuery } from "@ce/db";
import type { StepInput } from "./definitions.ts";
import type { StepRow } from "./store.ts";

type ControlRow = Row<typeof trackingControls>;

const sameWords = (a: StepRow, b: StepInput, first: boolean) =>
  a.body === b.body && (!first || a.subject === b.subject);

/** The old position each new step (by its position) takes its controls from. */
export function carriedPositions(
  before: readonly StepRow[],
  after: readonly StepInput[],
): Map<number, number> {
  const taken = new Set<number>();
  const carried = new Map<number, number>();
  after.forEach((step, index) => {
    const match = before.find(
      (old) => !taken.has(old.position) && sameWords(old, step, index === 0),
    );
    if (match === undefined) return;
    taken.add(match.position);
    carried.set(index + 1, match.position);
  });
  if (before.length === after.length)
    after.forEach((_step, index) => {
      const position = index + 1;
      if (!carried.has(position) && !taken.has(position)) carried.set(position, position);
    });
  return carried;
}

/** The rows that copy the old version's step controls to `version`, for the save's batch. */
export async function carriedControls(
  db: Database,
  workspaceId: Id<"ws">,
  sequence: { readonly id: string; readonly version: number },
  steps: { readonly before: readonly StepRow[]; readonly after: readonly StepInput[] },
  version: number,
): Promise<ScopedQuery<unknown>[]> {
  const workspace = db.forWorkspace(workspaceId);
  const rows: ControlRow[] = await workspace.select(trackingControls, {
    where: and(
      eq(trackingControls.target, "step"),
      eq(trackingControls.targetId, sequence.id),
      eq(trackingControls.version, sequence.version),
    ),
  });
  if (rows.length === 0) return [];
  const byPosition = new Map(rows.map((row) => [row.position, row]));
  const copies = [...carriedPositions(steps.before, steps.after)].flatMap(([position, from]) => {
    const row = byPosition.get(from);
    if (row === undefined) return [];
    const { opens, clicks, untrackedLinks, updatedBy } = row;
    return [
      {
        target: "step" as const,
        targetId: sequence.id,
        version,
        position,
        opens,
        clicks,
        untrackedLinks,
        updatedBy,
      },
    ];
  });
  return copies.length === 0
    ? []
    : [workspace.insert(trackingControls, copies, { ignoreConflicts: true })];
}
