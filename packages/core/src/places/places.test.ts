import { describe, expect, it } from "vitest";
import { COMPANY_STAGES, PERSON_STAGES, placeOf, stageCounts } from "./index.ts";

describe("places (CR-204)", () => {
  it("CR-204 takes a stage and its reason apart", () => {
    expect(placeOf("paused:out_of_office")).toEqual({ stage: "paused", reason: "out_of_office" });
    expect(placeOf("finished:")).toEqual({ stage: "finished", reason: null });
  });

  it("CR-204 names every stage, also those with nobody, and loses nobody", () => {
    const counts = stageCounts(PERSON_STAGES, [
      { place: "stopped:bounced", count: 2 },
      { place: "stopped:unsubscribed", count: 1 },
      { place: "in_review:ready", count: 4 },
    ]);
    expect(Object.keys(counts)).toEqual([...PERSON_STAGES]);
    expect(counts).toMatchObject({ stopped: 3, in_review: 4, queued: 0 });
    expect(Object.keys(stageCounts(COMPANY_STAGES, []))).toEqual([...COMPANY_STAGES]);
  });
});
