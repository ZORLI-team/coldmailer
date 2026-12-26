/** Why an enrolment stands where it does, and when its next email goes (CR-204). */
import { whenNext } from "../../../components/places/reasons.ts";
import type { Enrolment } from "../queries.ts";
import { dateOf, stateOf } from "./labels.ts";
import { lw } from "../../campaigns/components/messages.ts";
import { sqw } from "./messages.ts";

export function stateText(
  enrolment: Enrolment,
  waitingLine: (id: string) => string | undefined,
): string | undefined {
  const { reason } = stateOf(enrolment);
  const live = enrolment.status === "active" || enrolment.status === "paused";
  // Nothing goes to anyone while its campaign is a draft or paused (AC-F042-4; CR-226).
  if (live && enrolment.heldBy !== null)
    return lw(
      enrolment.heldBy === "draft"
        ? "campaigns.enrolments.waitsLaunch"
        : "campaigns.enrolments.waitsResume",
    );
  if (enrolment.status === "active")
    return whenNext({
      first: enrolment.stepsSent === 0,
      nextAt: enrolment.nextAt,
      timeZone: enrolment.timeZone,
      waits: waitingLine(enrolment.id),
    });
  if (reason === null) return undefined;
  if (enrolment.pauseReason === "out_of_office" && enrolment.resumeAt !== null)
    return sqw("sequences.pause.until", { date: dateOf(enrolment.resumeAt) });
  return sqw(reason);
}
