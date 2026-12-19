/**
 * The closed-contact enrolment guard (CR-139): a contact closed by a
 * not-interested reply (`close_contact`) is never enrolled again.
 */
import { AppError } from "@ce/core/errors";
import { contacts, eq } from "@ce/db";
import type { EnrollmentGuard } from "../../sequences/guards.ts";
import { CONTACT_ERRORS } from "../errors.ts";

const NOTHING = Object.freeze({ queries: [], events: [] });

export const closedContactGuard: EnrollmentGuard = async (runtime, enrolment) => {
  if (enrolment.contactId === null) return NOTHING;
  const [row] = await runtime.db.forWorkspace(enrolment.workspaceId).select(contacts, {
    where: eq(contacts.id, enrolment.contactId),
    limit: 1,
  });
  if (row?.status === "closed")
    throw new AppError(CONTACT_ERRORS.closed, { details: { contactId: enrolment.contactId } });
  return NOTHING;
};
