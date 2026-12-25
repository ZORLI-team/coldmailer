/** Everyone's emails over time (CR-206), read when the screen opens and when a person comes back to it. */
import { useGetSendSchedule, type Schemas } from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";

export type Schedule = Schemas.SendSchedule;
export type ScheduledPerson = Schemas.ScheduledPerson;
export type ScheduledEmail = ScheduledPerson["emails"][number];

export function useSchedule() {
  return useGetSendSchedule({}, { enabled: useWorkspaceChosen() });
}
