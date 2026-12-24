import { describe, expect, it } from "vitest";
import { inputsHashOf } from "./unchanged.ts";

const read = { readHash: "a1", model: "m", provider: "p", promptVersion: "v" };
const company = {
  name: "Harbour Dental",
  domain: "harbourdental.example",
  employees: 12,
  industry: null,
  location: null,
};
const OWN = "sgn_01JD0000000000000000000001";
const hashWith = (present: string[], names: Record<string, string>) =>
  inputsHashOf(read, 1, company, { present, absent: [], pagesChecked: 2, names });

describe("CR-180 own site signals in a kept score", () => {
  it("asks again when an own signal is newly seen or renamed", async () => {
    const seen = await hashWith([OWN], { [OWN]: "Fits implants" });
    expect(await hashWith([OWN], { [OWN]: "Fits implants" })).toBe(seen);
    expect(await hashWith([OWN], { [OWN]: "Offers implants" })).not.toBe(seen);
    expect(await hashWith([], { [OWN]: "Fits implants" })).not.toBe(seen);
  });

  it("keeps the score when only a signal that was not seen is renamed", async () => {
    expect(await hashWith([], { [OWN]: "Fits implants" })).toBe(
      await hashWith([], { [OWN]: "Offers implants" }),
    );
  });
});
