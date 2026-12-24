/**
 * Who is being emailed now (CR-177): the filters that keep a contact with a
 * running or waiting enrolment, and that contact's company, out of what
 * Review offers and what calibration researches. A stopped or completed
 * enrolment does not count, so its contact may be reviewed again.
 */
import {
  and,
  companies,
  contacts,
  enrollments,
  eq,
  inArray,
  or,
  type ScopedRepository,
} from "@ce/db";

const live = () => inArray(enrollments.status, ["active", "paused"]);

/** A running or waiting enrolment of the contact (the outer query's `contacts` row), by id or address. */
export function contactBeingEmailed(workspace: ScopedRepository) {
  return workspace.exists(
    enrollments,
    and(
      or(eq(enrollments.contactId, contacts.id), eq(enrollments.address, contacts.email)),
      live(),
    ),
  );
}

/** A running or waiting enrolment at the company (the outer query's `companies` row), by id or domain. */
export function companyBeingEmailed(workspace: ScopedRepository) {
  return workspace.exists(
    enrollments,
    and(
      or(eq(enrollments.companyId, companies.id), eq(enrollments.companyDomain, companies.domain)),
      live(),
    ),
  );
}
