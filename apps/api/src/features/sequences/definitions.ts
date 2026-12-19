/**
 * Creating sequences and saving new versions (AC-F032-4): an edit never
 * changes the steps an enrolment runs; it writes the next version's steps
 * and moves the sequence to it, so only new enrolments use it. Two edits
 * of the same version race on the steps' unique index; the second is told
 * the version changed. The steps' tracking controls are carried to the
 * steps that stay the same (`./step-controls.ts`).
 */
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, eq, sequenceSteps, sequences } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { SEQUENCE_ERRORS } from "./errors.ts";
import { carriedControls } from "./step-controls.ts";
import { findSequence, stepsOf, type SequenceRow, type StepRow } from "./store.ts";

export interface StepInput {
  /** Days after the step before (after the enrolment, for the first email). */
  readonly delayDays: number;
  /** The first email's subject template; follow-ups have none (they reply in its thread). */
  readonly subject: string | null;
  readonly body: string;
}

export interface SequenceInput {
  readonly name: string;
  readonly steps: readonly StepInput[];
}

export interface SequenceDefinition {
  readonly sequence: SequenceRow;
  readonly steps: readonly StepRow[];
}

function stepRows(sequenceId: string, version: number, steps: readonly StepInput[]) {
  return steps.map((step, index) => ({
    sequenceId,
    version,
    position: index + 1,
    delayDays: step.delayDays,
    subject: index === 0 ? step.subject : null,
    body: step.body,
  }));
}

export async function createSequence(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  input: SequenceInput,
  actor: string,
): Promise<SequenceDefinition> {
  const id = runtime.newId("seq");
  const workspace = runtime.db.forWorkspace(workspaceId);
  await runtime.db.batch([
    workspace.insert(sequences, {
      id,
      name: input.name,
      version: 1,
      createdBy: actor,
      updatedBy: actor,
    }),
    workspace.insert(sequenceSteps, stepRows(id, 1, input.steps)),
  ]);
  return await sequenceDefinition(runtime, workspaceId, id);
}

/** Saves `input` as the version after `basedOn`, which must be the current one. */
export async function saveVersion(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  sequenceId: string,
  input: SequenceInput & { readonly basedOn: number },
  actor: string,
): Promise<SequenceDefinition> {
  const current = await findSequence(runtime.db, workspaceId, sequenceId);
  if (current === null) throw new AppError(SEQUENCE_ERRORS.notFound);
  if (current.version !== input.basedOn)
    throw new AppError(SEQUENCE_ERRORS.versionChanged, {
      details: { version: current.version },
    });
  const version = current.version + 1;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const before = await stepsOf(runtime.db, workspaceId, sequenceId, current.version);
  const controls = await carriedControls(
    runtime.db,
    workspaceId,
    current,
    { before, after: input.steps },
    version,
  );
  try {
    await runtime.db.batch([
      workspace.insert(sequenceSteps, stepRows(sequenceId, version, input.steps)),
      ...controls,
      workspace.update(
        sequences,
        { name: input.name, version, updatedBy: actor },
        and(eq(sequences.id, sequenceId), eq(sequences.version, input.basedOn)),
      ),
    ]);
  } catch (error) {
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(SEQUENCE_ERRORS.versionChanged, { cause: error });
    throw error;
  }
  return await sequenceDefinition(runtime, workspaceId, sequenceId);
}

/** The sequence with the steps of `version` (its current one by default). */
export async function sequenceDefinition(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  sequenceId: string,
  version?: number,
): Promise<SequenceDefinition> {
  const sequence = await findSequence(runtime.db, workspaceId, sequenceId);
  if (sequence === null) throw new AppError(SEQUENCE_ERRORS.notFound);
  const steps = await stepsOf(runtime.db, workspaceId, sequenceId, version ?? sequence.version);
  if (steps.length === 0)
    throw new AppError(SEQUENCE_ERRORS.notFound, { details: { version: version ?? null } });
  return { sequence, steps };
}
