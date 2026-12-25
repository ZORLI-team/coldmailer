/** What the Schedule screen keeps in its address (CR-206): how many weeks from now, and one campaign. */
export interface ScheduleSearch {
  readonly week?: number | undefined;
  readonly campaign?: string | undefined;
}

/** Reads the address; anything that is not one of ours is left out. */
export function parseScheduleSearch(search: Record<string, unknown>): ScheduleSearch {
  const week = Number(search["week"]);
  const { campaign } = search;
  return {
    week: Number.isInteger(week) && week !== 0 ? week : undefined,
    campaign: typeof campaign === "string" && campaign.startsWith("cmp_") ? campaign : undefined,
  };
}
