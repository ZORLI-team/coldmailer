/**
 * The moment a message is handed to the provider (CR-139). A failure after
 * it may mean the message went out: a timeout, a dropped connection, a
 * server error or an answer we could not read. Retrying those sent the
 * message twice, so they become `mail.outcome_unknown`, which is not
 * retried. A clear refusal stays as it is, since nothing was sent: a
 * rejection, a sign-in refused, a request to slow down, a 503 (the provider
 * did not take the call) and any SMTP reply the server gave.
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "./errors.ts";

const HTTP_UNAVAILABLE = 503;
const MAYBE_SENT: ReadonlySet<string> = new Set([
  MAIL_ERRORS.unavailable.code,
  MAIL_ERRORS.badResponse.code,
]);

/** Whether this failure, after the hand over, leaves the message possibly sent. */
export function maybeSent(error: unknown): boolean {
  if (!(error instanceof AppError)) return true;
  if (!MAYBE_SENT.has(error.code)) return false;
  return error.details["reply"] === undefined && error.details["status"] !== HTTP_UNAVAILABLE;
}

/** Runs the hand over; a failure that may have sent the message is `mail.outcome_unknown`. */
export async function handOver<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!maybeSent(error)) throw error;
    const during = error instanceof AppError ? error.code : "unexpected";
    throw new AppError(MAIL_ERRORS.outcomeUnknown, { details: { during }, cause: error });
  }
}
