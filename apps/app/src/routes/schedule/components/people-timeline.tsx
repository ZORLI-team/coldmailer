/** The schedule on a tablet and a desktop (CR-206): one row for each person, in their campaigns. */
import { Timeline, type TimelineGroup } from "@ce/ui/views";
import { STATE, type PlacedEmail, type ShownDay } from "./days.ts";
import { markOf, nextOf } from "./emails-in-words.ts";
import { sdw } from "./messages.ts";
import { PersonLink } from "./person-link.tsx";
import type { ScheduledPerson } from "../queries.ts";

export interface PlacedPerson {
  readonly person: ScheduledPerson;
  readonly emails: readonly PlacedEmail[];
}

function groupsOf(people: readonly PlacedPerson[]): TimelineGroup[] {
  const groups = new Map<string, PlacedPerson[]>();
  for (const each of people) {
    const key = each.person.campaignId ?? "";
    groups.set(key, [...(groups.get(key) ?? []), each]);
  }
  return [...groups].map(([key, members]) => ({
    key,
    name: members[0]?.person.campaignName ?? sdw("schedule.noCampaign"),
    rows: members.map(({ person, emails }) => ({
      key: person.enrollmentId,
      name: <PersonLink person={person} />,
      detail: nextOf(person),
      marks: emails.map((email) => ({
        day: email.day,
        state: STATE[email.state],
        text: String(email.step),
        label: markOf(email, person),
      })),
    })),
  }));
}

export function PeopleTimeline(props: {
  days: readonly ShownDay[];
  people: readonly PlacedPerson[];
}) {
  return (
    <Timeline
      label={sdw("schedule.timeline")}
      rowsLabel={sdw("schedule.person")}
      todayLabel={sdw("schedule.today")}
      days={props.days}
      groups={groupsOf(props.people)}
    />
  );
}
