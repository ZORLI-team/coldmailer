// CR-186: the day of return in an absence notice, read by rule; unsure is null.
import { describe, expect, it } from "vitest";
import { returnDateIn } from "./return-date.ts";

const ARRIVED = "2026-12-24";

describe("the day an absence notice names", () => {
  it.each([
    ["I am out of office until 4 January.", "2027-01-04"],
    ["I'll be back on Monday, January 4th, 2027.", "2027-01-04"],
    ["Returning to the office on the 4th of January", "2027-01-04"],
    ["I will be back in the office on 2027-01-11.", "2027-01-11"],
    ["Out from 23 December, back on 28 December.", "2026-12-28"],
    ["Ich bin bis zum 4.1.2027 im Urlaub.", "2027-01-04"],
    ["Ich bin ab dem 4. Januar wieder erreichbar.", "2027-01-04"],
    ["Je suis en congés jusqu’au 4 janvier 2027", "2027-01-04"],
    ["Estaré de vacaciones hasta el 4 de enero.", "2027-01-04"],
  ])("CR-186 %j", (text, date) => {
    expect(returnDateIn(text, ARRIVED)).toBe(date);
  });

  it.each([
    "I am out of office.",
    // Day or month first: nobody can tell.
    "I am back on 1/4/2027.",
    "I will be back next week.",
    // Past, too far off, or no such day.
    "I was out until 3 December 2026.",
    "Back on 4 January 2029.",
    "Back on 31 February.",
    // Not a day of return.
    "Our office moved on 4 January. I am on leave.",
    "I am back at 10 people now.",
  ])("CR-186 %j names none", (text) => {
    expect(returnDateIn(text, ARRIVED)).toBeNull();
  });
});
