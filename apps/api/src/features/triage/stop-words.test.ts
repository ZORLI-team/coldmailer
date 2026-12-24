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
    // CR-186: the same in other languages, each a whole sentence.
    "Bitte keine weiteren E-Mails.",
    "Guten Tag,\n\nbitte senden Sie mir keine E-Mails mehr.",
    "Bitte nehmen Sie mich aus Ihrem Verteiler",
    "Merci de me désinscrire.",
    "Ne m’écrivez plus",
    "No me escriban más, gracias.",
    "Por favor, darme de baja",
    "Non mi scriva più.",
    "Stuur mij geen mails meer",
    "Não me enviem mais e-mails",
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
    "Bitte schicken Sie mir keine E-Mails, rufen Sie mich an.",
    "Können sich Kunden bei Ihnen selbst abmelden?",
    "No me escriban antes de marzo.",
    "Ne m'envoyez plus de mails avant lundi.",
  ])("CR-164 %j is left to the classifier", (text) => {
    expect(asksToStop(text)).toBe(false);
  });
});
