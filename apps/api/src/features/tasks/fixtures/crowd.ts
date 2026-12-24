/**
 * A crowd of simulated agents (CR-185). Each does what real ones do: works,
 * loses an answer and asks again, sends twice, hands in wrong fields, gives
 * back for every reason, or goes silent and returns late. Every agent has
 * chances of its own from the seed, and the ledger notes what each was told.
 */
import type { TaskGiveBackReason } from "@ce/core/tasks";
import type { TaskOutcome } from "../work/answer.ts";
import { ANSWER, PAGE, requestId, Worker, type As } from "./tasks-api.ts";

/** Numbers from 0 to 1 that a seed repeats (mulberry32). */
export function chances(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** What every agent was told, and what should not have happened. */
export class Ledger {
  /** `task:attempt` and the agent it was given to. */
  readonly given = new Map<string, string>();
  /** How often a result of a task was accepted. */
  readonly accepted = new Map<string, number>();
  readonly codes = new Map<string, number>();
  readonly wrong: string[] = [];

  note(outcome: TaskOutcome): void {
    const { code, task, agent } = outcome;
    this.codes.set(code, (this.codes.get(code) ?? 0) + 1);
    if (task === undefined) return;
    if (code === "task.taken") {
      const key = `${task.id}:${String(task.attempt)}`;
      const holder = this.given.get(key) ?? agent?.id;
      if (holder !== agent?.id) this.wrong.push(`${key} was given to two agents`);
      this.given.set(key, holder ?? "");
    }
    if (code === "task.accepted" || code === "task.waiting_for_approval")
      this.accepted.set(task.id, (this.accepted.get(task.id) ?? 0) + 1);
  }
}

interface Job {
  readonly id: string;
  readonly attempt: number;
  readonly fields: readonly string[];
}

const RIGHT: Readonly<Record<string, unknown>> = {
  answer: ANSWER,
  link: { name: "link", value: PAGE },
  title: { name: "title", value: "A sample" },
};
const WRONG: Readonly<Record<string, unknown>> = {
  answer: { ...ANSWER, quote: "words that are not on the page" },
  link: { name: "link", value: "not a link" },
  title: { name: "title", value: "" },
};
const filled = (form: Readonly<Record<string, unknown>>, names: readonly string[]) =>
  names.flatMap((name) => (name in form ? [form[name]] : []));

type Turn =
  "vanishes" | "holds" | "saves" | "errs" | "finishes" | "finishes_twice" | TaskGiveBackReason;
/** What an agent does with its task, and in how many of a hundred turns. */
const TURNS: readonly (readonly [Turn, number])[] = [
  ["vanishes", 8],
  ["holds", 4],
  ["saves", 6],
  ["errs", 10],
  ["service_down", 4],
  ["info_missing", 3],
  ["tool_missing", 3],
  ["cannot_do", 4],
  ["finishes_twice", 8],
  ["finishes", 50],
];

function turnOf(luck: number): Turn {
  let left = luck * 100;
  for (const [turn, share] of TURNS) {
    if (left < share) return turn;
    left -= share;
  }
  return "finishes";
}

/** Codes after which the agent still has the task. */
const STILL_MINE = ["task.result_needs_fixing", "task.saved", "task.held", "assistant.slow_down"];
const SMALL_JOBS = 3;
/** Rounds a silent agent stays away: some shorter than a hold, some longer. */
const LONGEST_ABSENCE = 24;

export class CrowdAgent extends Worker {
  private jobs: Job[] = [];
  private awayUntil = 0;

  constructor(
    person: As,
    tools: string[],
    private readonly ledger: Ledger,
    private readonly chance: () => number,
  ) {
    super(person, tools);
  }

  /** One thing it does in this round; `calm` leaves out what goes wrong. */
  async act(round: number, calm: boolean): Promise<void> {
    if (round < this.awayUntil && !calm) return;
    const [job] = this.jobs;
    const wantsMore = this.jobs.length < SMALL_JOBS && this.chance() < 0.15;
    if (job === undefined || wantsMore) await this.askForWork(calm);
    else await this.workOn(job, round, calm);
  }

  private async askForWork(calm: boolean): Promise<void> {
    const request_id = requestId();
    const luck = calm ? 1 : this.chance();
    // A new agent asks alone the first time, as its number comes with the answer.
    const twins = luck < 0.05 && this.id !== undefined ? 2 : 1;
    const outcomes = await Promise.all(
      Array.from({ length: twins }, () => this.ask({ request_id })),
    );
    // The answer got lost on its way, so the same request is sent again.
    if (luck >= 0.05 && luck < 0.2) outcomes.push(await this.ask({ request_id }));
    for (const outcome of outcomes) this.ledger.note(outcome);
    const taken = outcomes.filter(({ code }) => code === "task.taken");
    if (new Set(taken.map(({ task }) => task?.id)).size > 1)
      this.ledger.wrong.push(`${request_id} was given two tasks`);
    const { task, work } = taken.at(-1) ?? {};
    if (task === undefined || work === undefined) return;
    const fields = work.fields.map(({ name }) => name);
    this.jobs.push({ id: task.id, attempt: task.attempt, fields });
  }

  private async workOn(job: Job, round: number, calm: boolean): Promise<void> {
    const turn = calm ? "finishes" : turnOf(this.chance());
    const outcomes = await Promise.all(this.calls(job, turn));
    for (const outcome of outcomes) this.hear(job, outcome);
    if (turn === "vanishes")
      this.awayUntil = round + 1 + Math.floor(this.chance() * LONGEST_ABSENCE);
  }

  /** The calls it makes in this turn, all in the same instant. */
  private calls(job: Job, turn: Turn): Promise<TaskOutcome>[] {
    const finish = () => this.result(job, filled(RIGHT, job.fields));
    switch (turn) {
      case "vanishes":
        // Half of them saved what they had before they went silent.
        return this.chance() < 0.5 ? [this.save(job)] : [];
      case "holds":
        return [this.hold(job)];
      case "saves":
        return [this.save(job)];
      case "errs":
        return [this.result(job, filled(WRONG, job.fields))];
      case "finishes":
        return [finish()];
      case "finishes_twice":
        // A retry that crossed its answer.
        return [finish(), finish()];
      default:
        return [this.giveBack(job, turn)];
    }
  }

  private save(job: Job) {
    return this.result(job, filled(RIGHT, job.fields.slice(0, 1)), { finish: false });
  }

  private hear(job: Job, outcome: TaskOutcome): void {
    this.ledger.note(outcome);
    if (!STILL_MINE.includes(outcome.code)) this.jobs = this.jobs.filter((each) => each !== job);
  }
}
