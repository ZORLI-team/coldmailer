/** The schedule on a phone (CR-206): the days with something on them, one under another. */
import { TimelineMarkShape } from "@ce/ui/views";
import { STATE, type ShownDay } from "./days.ts";
import { markOf } from "./emails-in-words.ts";
import { sdw } from "./messages.ts";
import type { PlacedPerson } from "./people-timeline.tsx";
import { PersonLink } from "./person-link.tsx";

export function Agenda(props: { days: readonly ShownDay[]; people: readonly PlacedPerson[] }) {
  const { days, people } = props;
  return days.map((day, index) => {
    const onDay = people.flatMap(({ person, emails }) =>
      emails.filter((email) => email.day === index).map((email) => ({ person, email })),
    );
    if (onDay.length === 0) return null;
    return (
      <section key={day.key} className="ce-schedule__day" aria-labelledby={`day-${day.key}`}>
        <h2 id={`day-${day.key}`} className="ui-label">
          {day.today === true ? sdw("schedule.today") : day.weekday} {day.label}
          <span>{sdw("schedule.day.count", { count: onDay.length })}</span>
        </h2>
        <ul>
          {onDay.map(({ person, email }) => (
            <li key={`${person.enrollmentId}:${String(email.step)}`}>
              <TimelineMarkShape state={STATE[email.state]} text={String(email.step)} />
              <span>
                <PersonLink person={person} />
                <span className="ui-small">{markOf(email, person)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
