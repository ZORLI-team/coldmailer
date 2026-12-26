import { describe, expect, it } from "vitest";
import * as time from "./index.ts";

describe("@ce/core/time", () => {
  it("CL-CODE-03 names each unit of time once, with its length", () => {
    expect(time).toMatchObject({
      SECONDS_PER_HOUR: 3600,
      DAYS_PER_WEEK: 7,
      MS_PER_SECOND: 1000,
      MS_PER_MINUTE: 60_000,
      MS_PER_HOUR: 3_600_000,
      MS_PER_DAY: 86_400_000,
    });
  });

  it("CR-228 reads a clock time as the minutes since midnight", () => {
    expect(["00:00", "09:30", "23:59"].map(time.minutesOfClock)).toEqual([0, 570, 1439]);
  });
});
