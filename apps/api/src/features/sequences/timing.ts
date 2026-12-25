/** Times the sequence engine works out, in epoch milliseconds. */
import { OUT_OF_OFFICE_PAUSE_DAYS } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";

/** When an out-of-office pause ends if the reply named no return date. */
export function defaultResumeAt(storedAt: number): number {
  return storedAt + OUT_OF_OFFICE_PAUSE_DAYS * MS_PER_DAY;
}
