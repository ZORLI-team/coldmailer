/**
 * A campaign's last day (CR-260), when it has one: an invitation to a fair
 * should not go out after the fair. Emails may leave through that day in the
 * recipient's own time zone; from the next on nobody joins the campaign and
 * those still in its sequence stop. Without a last day nothing ends.
 */
import { MS_PER_DAY } from "@ce/core/time";
import type { campaigns, Row } from "@ce/db";

type Ending = Pick<Row<typeof campaigns>, "endsOn">;

/** After midnight UTC at the start of a day, when that day is over in every time zone: the last one is half a day behind. */
const OVER_EVERYWHERE_MS = MS_PER_DAY + MS_PER_DAY / 2;
const LAST_ZONE = "Etc/GMT+12";

const dayAt = (at: number, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);

/** Whether `at` is after the campaign's last day in this time zone, or in every one. */
export function campaignEnded(
  campaign: Ending | null,
  at: number,
  timeZone: string = LAST_ZONE,
): boolean {
  const last = campaign?.endsOn ?? null;
  return last !== null && dayAt(at, timeZone) > last;
}

/** `at`, or when the campaign is over everywhere if that is sooner, so that who waits longer stops then. */
export function noLaterThanEnd(campaign: Ending | null, at: number): number {
  const last = campaign?.endsOn ?? null;
  return last === null ? at : Math.min(at, Date.parse(last) + OVER_EVERYWHERE_MS);
}
