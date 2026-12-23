// CR-164: a plain "stop" is honoured by rule, with no model asked, and a
// sentence that only looks like one goes on to the classifier.
import { describe, expect, it } from "vitest";
import { asksToStop } from "./stop-words.ts";

describe("a plain request to stop", () => {
  it.each([
    "STOP",
    "Stop.",
    "Unsubscribe",
    "unsubscribe please",
    "Please unsubscribe.\n\nPriya",
    "Hi Sam,\n\nRemove me please",
    "opt-out",
    "Hi Sam, please remove me from your list.",
    "Please take me off your mailing list, thanks",
    "Not interested. Don't email me again.",
    "don’t send me emails",
    "Do not contact me again!",
    "Please stop emailing me",
    "Stop sending me these emails.",
    "No more emails please",
    "I want to unsubscribe",
    "Unsubscribe me from this list",
    "Please remove my email address from your database",
  ])("CR-164 %j asks to stop", (text) => {
    expect(asksToStop(text)).toBe(true);
  });

  it.each([
    "",
    "Hi Sam,",
    "Stop by our office on Tuesday.",
    "Don't email me, call me instead.",
    "We had to stop hiring this year.",
    "Not interested, thanks.",
    "Don't contact me before March.",
    "How do your customers unsubscribe?",
    "Please don't send me emails about pricing until we have spoken.",
    "Could you remove me and add Priya instead?",
    "Our unsubscribe page is broken. Can you help?",
  ])("CR-164 %j is left to the classifier", (text) => {
    expect(asksToStop(text)).toBe(false);
  });
});
