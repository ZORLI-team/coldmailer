/** A person on the schedule, linked to where they stand (CR-206). */
import { TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { ScheduledPerson } from "../queries.ts";
import { whoOf } from "./emails-in-words.ts";

export function PersonLink({ person }: { person: ScheduledPerson }) {
  return (
    <TextLink asChild>
      <Link to="/people" search={{ q: person.email }}>
        {whoOf(person)}
      </Link>
    </TextLink>
  );
}
