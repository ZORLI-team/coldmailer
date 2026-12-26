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
  notIndexed,
  or,
  type ScopedRepository,
  type SQL,
} from "@ce/db";

const live = () => inArray(notIndexed(enrollments.status), ["active", "paused"]);

/**
 * Whether a running or waiting enrolment matches either condition: a lookup
 * for each, since SQLite answers one lookup with an "or" by reading every
 * live enrolment of the workspace (CR-229).
 */
function eitherExists(workspace: ScopedRepository, one: SQL, other: SQL): SQL {
  const first = workspace.exists(enrollments, and(one, live()));
  return or(first, workspace.exists(enrollments, and(other, live()))) ?? first;
}

/** A running or waiting enrolment of the contact (the outer query's `contacts` row), by id or address. */
export function contactBeingEmailed(workspace: ScopedRepository) {
  return eitherExists(
    workspace,
    eq(enrollments.contactId, contacts.id),
    eq(enrollments.address, contacts.email),
  );
}

/** A running or waiting enrolment at the company (the outer query's `companies` row), by id or domain. */
export function companyBeingEmailed(workspace: ScopedRepository) {
  return eitherExists(
    workspace,
    eq(enrollments.companyId, companies.id),
    eq(enrollments.companyDomain, companies.domain),
  );
}
