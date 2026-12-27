/**
 * Why an approved email has not left yet and when it should (CR-202), for the
 * list on Mailboxes and beside each running contact of a campaign or sequence.
 */
import { useListWaitingEmails, type Schemas } from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { momentForBoth } from "../time-zone/their-time.ts";
import { wtw } from "./messages.ts";

export type WaitingEmail = Schemas.WaitingEmail;

export function useWaitingEmails() {
  return useListWaitingEmails({}, { enabled: useWorkspaceChosen() });
}

/** What a running enrolment's next email waits for, in one line; undefined when it is not due or not known. */
export function useWaitingLine(): (enrollmentId: string) => string | undefined {
  const { data } = useWaitingEmails();
  const byId = new Map(data?.items.map((each) => [each.enrollmentId, each]));
  return (enrollmentId) => {
    const email = byId.get(enrollmentId);
    if (email === undefined) return undefined;
    if (email.expectedAt === null) return wtw("waiting.line.paused");
    return wtw(`waiting.line.${email.waitsFor}`, {
      time: momentForBoth(email.expectedAt, email.timeZone),
    });
  };
}
