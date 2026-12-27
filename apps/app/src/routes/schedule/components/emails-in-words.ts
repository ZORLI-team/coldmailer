/** A scheduled email in words (CR-206): for its mark, and as what comes next for a person. */
import { momentForBoth } from "../../../components/time-zone/their-time.ts";
import type { ScheduledEmail, ScheduledPerson } from "../queries.ts";
import { sdw } from "./messages.ts";

const timeOf = ({ at }: ScheduledEmail, { timeZone }: ScheduledPerson) =>
  at === null ? "" : momentForBoth(at, timeZone);

export const markOf = (email: ScheduledEmail, person: ScheduledPerson): string =>
  sdw(`schedule.mark.${email.state}`, { step: email.step, time: timeOf(email, person) });

export function nextOf(person: ScheduledPerson): string | undefined {
  const next = person.emails.find(({ state }) => state !== "sent");
  if (next === undefined || next.state === "sent") return undefined;
  return sdw(`schedule.next.${next.state}`, { step: next.step, time: timeOf(next, person) });
}

export const whoOf = (person: ScheduledPerson): string => person.name ?? person.email;
