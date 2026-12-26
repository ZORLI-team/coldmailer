// CR-221: what is read of a reply when it is written below the quote, between
// quoted lines, or by an Outlook in another language.
import { describe, expect, it } from "vitest";
import { cleanReply, readableReply } from "./clean.ts";

const ATTRIBUTION = "On Mon, 3 Mar 2026 at 10:00, Ana <ana@brightside.example> wrote:";

describe("the text of a reply", () => {
  it("CR-221 an answer written below the quoted email is read", () => {
    const text = `${ATTRIBUTION}\n> Hi\n> Not for you? Reply stop.\n\nPlease unsubscribe me.`;
    expect(cleanReply(text)).toBe("Please unsubscribe me.");
    expect(readableReply(text)).toBe("Please unsubscribe me.");
  });

  it("CR-221 answers between the quoted lines are read, also when the line above wraps", () => {
    const wrapped = "On Mon, 3 Mar 2026 at 10:00, Ana Lima\n<ana@brightside.example> wrote:";
    const text = `Hi Ana,\n\n${wrapped}\n\n> Does Tuesday work?\nYes.\n> Where?\nAt ours.`;
    expect(cleanReply(text)).toBe("Hi Ana,\n\nYes.\nAt ours.");
  });

  it("CR-221 history without quote marks still ends the reply", () => {
    expect(cleanReply(`Sounds good.\n\n${ATTRIBUTION}\nHi, reply stop to end.`)).toBe(
      "Sounds good.",
    );
    expect(cleanReply("Sure.\n\n-----Original Message-----\n> Hi\nstop")).toBe("Sure.");
  });

  it.each([
    ["Von: Ana Lima", "Gesendet: Montag, 3. März 2026 10:00"],
    ["De : Ana Lima", "Envoyé : lundi 3 mars 2026 10:00"],
    ["De: Ana Lima", "Enviado: lunes, 3 de marzo de 2026 10:00"],
    ["Van: Ana Lima", "Verzonden: maandag 3 maart 2026 10:00"],
    ["Da: Ana Lima", "Inviato: lunedì 3 marzo 2026 10:00"],
  ])("CR-221 an Outlook block that starts %s ends the reply", (from, sent) => {
    expect(cleanReply(`Klingt gut.\n\n${from}\n${sent}\n\nNot for you? Reply stop.`)).toBe(
      "Klingt gut.",
    );
  });
});
