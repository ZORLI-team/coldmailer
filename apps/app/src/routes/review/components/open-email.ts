/** One first email in Review: whose it is, and which of theirs (CR-222: two personas can each have one). */
export interface OpenEmail {
  contactId: string;
  /** Absent in an address saved before CR-222: the person's newest that waits. */
  runId?: string | undefined;
}

/** Whether `email` is the one that is open. */
export const isOpen = (email: OpenEmail, open: OpenEmail | undefined): boolean =>
  open !== undefined &&
  email.contactId === open.contactId &&
  (open.runId === undefined || email.runId === open.runId);

/** The address of an email in Review. */
export const emailSearch = ({ contactId, runId }: OpenEmail) => ({
  contact: contactId,
  ...(runId === undefined ? {} : { run: runId }),
});
