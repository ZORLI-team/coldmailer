/** Why an enrolment stands where it does, and when its next email goes (CR-204). */
import { whenNext } from "../../../components/places/reasons.ts";
import type { Enrolment } from "../queries.ts";
import { dateOf, stateOf } from "./labels.ts";
import { sqw } from "./messages.ts";

export function stateText(
  enrolment: Enrolment,
  waitingLine: (id: string) => string | undefined,
): string | undefined {
  const { reason } = stateOf(enrolment);
  if (enrolment.status === "active")
    return whenNext({
      first: enrolment.stepsSent === 0,
      nextAt: enrolment.nextAt,
      waits: waitingLine(enrolment.id),
    });
  if (reason === null) return undefined;
  if (enrolment.pauseReason === "out_of_office" && enrolment.resumeAt !== null)
    return sqw("sequences.pause.until", { date: dateOf(enrolment.resumeAt) });
  return sqw(reason);
}
