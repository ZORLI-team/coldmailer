/**
 * What the stop-on-reply simulation checks (AC-F032-5): no step is sent
 * after a reply was stored. In the order things happened:
 *
 * - a reply from the enrolment's own contact means no later step to it,
 *   whatever triage says (every reply intent stops the contact or company;
 *   a reply triage cannot place waits for a person and stays held);
 * - a reply from anyone else at its company holds it too, until triage of
 *   that reply has said it stops only the replier (`stop_contact`); after
 *   `stop_company`, or while untriaged, no step to anyone there may leave;
 * - an out-of-office auto-reply holds the same way until triage has paused
 *   its contact (`pause_contact`): steps after that pause are expected, but
 *   never while it, or any earlier reply holding the enrolment, is untriaged.
 *
 * Enrolments are all made before the first email leaves, so every reply is
 * stored while the enrolments it concerns are running.
 */

export interface SimSend {
  readonly enrollment: string;
  readonly position: number;
  /** The simulation's event index when the step was sent. */
  readonly order: number;
}

export interface SimReply {
  readonly enrollment: string;
  /** The event index when the reply was stored. */
  readonly storedOrder: number;
  /** Triage's actions and when they were applied, or null while untriaged. */
  readonly triage: { readonly order: number; readonly actions: readonly string[] } | null;
  /** An out-of-office auto-reply: once triaged, it pauses its contact rather than stopping them. */
  readonly outOfOffice?: boolean;
}

export interface SimParty {
  readonly id: string;
  /** The company domain, or null for a personal address. */
  readonly company: string | null;
}

export interface Violation {
  readonly enrollment: string;
  readonly position: number;
  readonly kind: "own_reply" | "company_reply";
  readonly sendOrder: number;
  readonly replyOrder: number;
}

/** Whether triage of `reply` had let its colleagues go on before event `order`. */
function releasedBefore(reply: SimReply, order: number): boolean {
  const triage = reply.triage;
  if (triage === null || triage.order >= order) return false;
  const onlyReplier = ["stop_contact", "pause_contact"].some((action) =>
    triage.actions.includes(action),
  );
  return onlyReplier && !triage.actions.includes("stop_company");
}

/** Whether `reply` was an out-of-office auto-reply already triaged before event `order`. */
function pausedBefore(reply: SimReply, order: number): boolean {
  return reply.outOfOffice === true && reply.triage !== null && reply.triage.order < order;
}

export function stopOnReplyViolations(
  parties: readonly SimParty[],
  replies: readonly SimReply[],
  sends: readonly SimSend[],
): Violation[] {
  const companyOf = new Map(parties.map((party) => [party.id, party.company]));
  const byCompany = new Map<string, SimReply[]>();
  const byOwner = new Map<string, SimReply[]>();
  for (const reply of replies) {
    byOwner.set(reply.enrollment, [...(byOwner.get(reply.enrollment) ?? []), reply]);
    const company = companyOf.get(reply.enrollment) ?? null;
    if (company !== null) byCompany.set(company, [...(byCompany.get(company) ?? []), reply]);
  }
  const violations: Violation[] = [];
  for (const send of sends) {
    const base = { enrollment: send.enrollment, position: send.position, sendOrder: send.order };
    for (const reply of byOwner.get(send.enrollment) ?? []) {
      if (reply.storedOrder < send.order && !pausedBefore(reply, send.order))
        violations.push({ ...base, kind: "own_reply", replyOrder: reply.storedOrder });
    }
    const company = companyOf.get(send.enrollment) ?? null;
    if (company === null) continue;
    for (const reply of byCompany.get(company) ?? []) {
      if (reply.enrollment === send.enrollment || reply.storedOrder >= send.order) continue;
      if (!releasedBefore(reply, send.order))
        violations.push({ ...base, kind: "company_reply", replyOrder: reply.storedOrder });
    }
  }
  return violations;
}

export interface StoredStep {
  readonly enrollment: string;
  readonly position: number;
  readonly createdAt: number;
}

export interface StoredReply {
  readonly enrollment: string;
  readonly createdAt: number;
}

/**
 * The same rule for the enrolment's own contact read from the stored rows
 * alone: no step message of an enrolment was stored later than a reply
 * from its contact. Ties are left to the order check above.
 */
export function storedStepsAfterReplies(
  steps: readonly StoredStep[],
  replies: readonly StoredReply[],
): StoredStep[] {
  const firstReply = new Map<string, number>();
  for (const reply of replies) {
    const known = firstReply.get(reply.enrollment);
    if (known === undefined || reply.createdAt < known)
      firstReply.set(reply.enrollment, reply.createdAt);
  }
  return steps.filter((step) => {
    const replied = firstReply.get(step.enrollment);
    return replied !== undefined && step.createdAt > replied;
  });
}
