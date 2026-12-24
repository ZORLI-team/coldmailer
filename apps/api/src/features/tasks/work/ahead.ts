/**
 * Not working too far ahead (CR-185): research and first emails are given
 * to agents only until enough emails are ready, or being written, for the
 * free first-email places of the next TASK_EMAILS_AHEAD_DAYS days, with the
 * follow-ups due in those days counted first. More would be written from
 * research that is old by the time it is sent. A rough count is enough: it
 * decides when to pause, never what is sent.
 */
import {
  DAILY_CAP_WARMED,
  RAMP_START_PER_DAY,
  RAMP_STEP_PER_DAY,
  TASK_EMAILS_AHEAD_DAYS,
  TASK_EMAILS_AHEAD_MIN,
  TASK_EMAILS_COUNTED_DAYS,
} from "@ce/core/constants";
import { RESEARCH_COMPANY, WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import {
  and,
  angles,
  countAll,
  daysAfter,
  enrollments,
  eq,
  fitScores,
  gt,
  gte,
  inArray,
  increment,
  isNull,
  lte,
  mailboxes,
  notInArray,
  or,
  sequenceSteps,
  tasks,
  type ScopedTable,
} from "@ce/db";
import { unreviewed } from "../../review/store.ts";
import { sendingPolicy } from "../../send/index.ts";
import { MS_PER_DAY, type Condition, type TaskContext } from "../context.ts";
import { typesOf } from "../types/store.ts";

type Counting = Pick<TaskContext, "runtime" | "repository" | "logger" | "workspaceId">;

async function count(
  { repository }: Counting,
  table: ScopedTable,
  where: Condition | undefined,
): Promise<number> {
  const [row] = await repository.aggregate(
    table,
    { count: countAll },
    { where, groupBy: [table.workspaceId] },
  );
  return row?.count ?? 0;
}

/** Emails the connected mailboxes may send in the days ahead, by their caps and how long they are connected. */
async function placesAhead(context: Counting): Promise<number> {
  const { repository, runtime, logger, workspaceId } = context;
  const [connected, { pacing }] = await Promise.all([
    repository.select(mailboxes, {
      where: and(
        isNull(mailboxes.removedAt),
        or(isNull(mailboxes.health), notInArray(mailboxes.health, ["stopped", "reconnect_needed"])),
      ),
    }),
    sendingPolicy(runtime, logger, workspaceId),
  ]);
  const {
    dailyCap = DAILY_CAP_WARMED,
    rampStartPerDay = RAMP_START_PER_DAY,
    rampStepPerDay = RAMP_STEP_PER_DAY,
  } = pacing;
  return connected.reduce((places, { connectedAt }) => {
    const age = Math.floor((runtime.now() - connectedAt) / MS_PER_DAY);
    for (let day = 0; day < TASK_EMAILS_AHEAD_DAYS; day += 1)
      places += Math.min(dailyCap, rampStartPerDay + rampStepPerDay * (age + day));
    return places;
  }, 0);
}

/** Follow-ups that are due in the days ahead. */
async function followUpsAhead(context: Counting): Promise<number> {
  const { repository, runtime } = context;
  const until = runtime.now() + TASK_EMAILS_AHEAD_DAYS * MS_PER_DAY;
  return await count(
    context,
    enrollments,
    and(
      eq(enrollments.status, "active"),
      gt(enrollments.stepsSent, 0),
      repository.exists(
        sequenceSteps,
        and(
          eq(sequenceSteps.sequenceId, enrollments.sequenceId),
          eq(sequenceSteps.version, enrollments.sequenceVersion),
          eq(sequenceSteps.position, increment(enrollments.stepsSent, 1)),
          lte(daysAfter(enrollments.lastSentAt, sequenceSteps.delayDays), until),
        ),
      ),
    ),
  );
}

/** First emails that wait for a decision, or are approved and not sent yet. */
async function emailsReady(context: Counting): Promise<number> {
  const { repository, runtime } = context;
  const since = runtime.now() - TASK_EMAILS_COUNTED_DAYS * MS_PER_DAY;
  const [waiting, approved] = await Promise.all([
    count(
      context,
      angles,
      and(
        inArray(angles.status, ["ready", "flagged"]),
        gte(angles.writtenAt, since),
        repository.exists(
          fitScores,
          and(
            eq(fitScores.companyId, angles.companyId),
            eq(fitScores.runId, angles.runId),
            eq(fitScores.status, "accepted"),
          ),
        ),
        unreviewed(repository),
      ),
    ),
    count(
      context,
      enrollments,
      and(eq(enrollments.status, "active"), eq(enrollments.stepsSent, 0)),
    ),
  ]);
  return waiting + approved;
}

/** The ids of the types whose tasks are not given out now; none while there is room for more. */
export async function typesNotNow(context: Counting): Promise<string[]> {
  const { repository, runtime } = context;
  const types = await typesOf({ db: runtime.db, repository });
  const idOf = (wanted: string) => types.find(({ key }) => key === wanted)?.id ?? "";
  const [research, writing] = [idOf(RESEARCH_COMPANY), idOf(WRITE_FIRST_EMAIL)];
  const tasksIn = (typeId: string, statuses: ("open" | "taken" | "review" | "blocked")[]) =>
    count(context, tasks, and(eq(tasks.typeId, typeId), inArray(tasks.status, statuses)));
  const [toResearch, toWrite] = await Promise.all([
    tasksIn(research, ["open"]),
    tasksIn(writing, ["open"]),
  ]);
  if (toResearch + toWrite === 0) return [];
  const [places, followUps, ready, beingWritten, beingResearched] = await Promise.all([
    placesAhead(context),
    followUpsAhead(context),
    emailsReady(context),
    tasksIn(writing, ["taken"]),
    tasksIn(research, ["taken"]),
  ]);
  const enough = Math.max(TASK_EMAILS_AHEAD_MIN, places - followUps);
  const emails = ready + beingWritten;
  return [
    ...(emails >= enough ? [writing] : []),
    // A company in research becomes an email to write.
    ...(emails + toWrite + beingResearched >= enough ? [research] : []),
  ];
}
