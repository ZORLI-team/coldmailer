/** A scheduled email in words (CR-206): for its mark, and as what comes next for a person. */
import { formatMoment } from "../../../lib/format.ts";
import type { ScheduledEmail, ScheduledPerson } from "../queries.ts";
import { sdw } from "./messages.ts";

const timeOf = ({ at }: ScheduledEmail) => (at === null ? "" : formatMoment(at));

export const markOf = (email: ScheduledEmail): string =>
  sdw(`schedule.mark.${email.state}`, { step: email.step, time: timeOf(email) });

export function nextOf(person: ScheduledPerson): string | undefined {
  const next = person.emails.find(({ state }) => state !== "sent");
  if (next === undefined || next.state === "sent") return undefined;
  return sdw(`schedule.next.${next.state}`, { step: next.step, time: timeOf(next) });
}

export const whoOf = (person: ScheduledPerson): string => person.name ?? person.email;
