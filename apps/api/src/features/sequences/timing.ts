/** Times the sequence engine works out, in epoch milliseconds. */
import { OUT_OF_OFFICE_PAUSE_DAYS } from "@ce/core/constants";

export const MS_PER_DAY = 86_400_000;
export const MS_PER_HOUR = 3_600_000;

/** When an out-of-office pause ends if the reply named no return date. */
export function defaultResumeAt(storedAt: number): number {
  return storedAt + OUT_OF_OFFICE_PAUSE_DAYS * MS_PER_DAY;
}
