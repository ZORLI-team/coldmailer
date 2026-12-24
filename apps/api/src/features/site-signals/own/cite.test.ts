// CR-180: a first email is written some time after the page was read; an own
// signal turned off, edited or removed in between is not cited any more.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { ownSignalSupports, signalSupports } from "../../../workflows/research/signals.ts";
import { mayCite } from "./cite.ts";

describe("citing own site signals", () => {
  it("CR-180 only at the version citable now; other evidence is untouched", () => {
    const id = newId("sgn");
    const citable = new Map([[ownSignalSupports({ id, version: 2 }), "Offers implants"]]);
    expect(mayCite(ownSignalSupports({ id, version: 2 }), citable)).toBe(true);
    expect(mayCite(ownSignalSupports({ id, version: 1 }), citable)).toBe(false);
    expect(mayCite(ownSignalSupports({ id: newId("sgn"), version: 2 }), citable)).toBe(false);
    expect(mayCite(signalSupports("online_booking"), citable)).toBe(true);
    expect(mayCite("who_they_serve", citable)).toBe(true);
  });
});
