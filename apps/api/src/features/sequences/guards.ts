/**
 * Enrolment guards (an extension point of `enrol`, T-053): features that
 * own rules about who may be enrolled add a guard with
 * `enrollmentGuards.define(name, guard)`. Each guard sees the enrolment
 * about to be made and either refuses it (throws an AppError) or answers
 * the rows and events to commit in the enrolment's own batch, so the rule's
 * record and the enrolment land together or not at all. Campaigns add
 * theirs (do-not-contact domains, company ownership) from the route
 * registry.
 */
import type { EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { ScopedQuery } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";

export interface GuardedEnrolment {
  readonly workspaceId: Id<"ws">;
  readonly enrollmentId: Id<"enr">;
  readonly sequenceId: string;
  readonly mailboxId: Id<"mbx">;
  /** The address, trimmed and lower case. */
  readonly address: string;
  readonly companyDomain: string | null;
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
  /** The recipient's. */
  readonly timeZone: string;
  /** The member enrolling, and the request's correlation id. */
  readonly userId: string;
  readonly correlationId: string;
}

export interface GuardWrites {
  readonly queries: readonly ScopedQuery<unknown>[];
  readonly events: readonly EventInput[];
}

export type EnrollmentGuard = (
  runtime: EventRuntime,
  enrolment: GuardedEnrolment,
) => Promise<GuardWrites>;

export interface EnrollmentGuards {
  /** Adds a guard; answers a function that removes it again. */
  define(name: string, guard: EnrollmentGuard): () => void;
  /** Runs every guard in order; the first refusal is thrown. */
  check(runtime: EventRuntime, enrolment: GuardedEnrolment): Promise<GuardWrites>;
}

export function createEnrollmentGuards(): EnrollmentGuards {
  const guards = new Map<string, EnrollmentGuard>();
  return Object.freeze({
    define(name: string, guard: EnrollmentGuard) {
      guards.set(name, guard);
      return () => {
        if (guards.get(name) === guard) guards.delete(name);
      };
    },
    async check(runtime: EventRuntime, enrolment: GuardedEnrolment) {
      const queries: ScopedQuery<unknown>[] = [];
      const events: EventInput[] = [];
      for (const guard of guards.values()) {
        const writes = await guard(runtime, enrolment);
        queries.push(...writes.queries);
        events.push(...writes.events);
      }
      return { queries, events };
    },
  });
}

/** The guards `enrol` runs. */
export const enrollmentGuards = createEnrollmentGuards();
