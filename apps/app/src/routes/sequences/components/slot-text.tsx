/**
 * Template text with each slot as a LetterSlot chip ("first name",
 * "opener, by AI") instead of its braces: the one way a template is shown,
 * in a sequence's steps and a campaign's subject lines (CR-123, UI-13).
 */
import { LetterSlot } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { slotLabel } from "./slots.ts";

const SLOT = /\{\{(ai:)?([a-z][a-z0-9_]*)\??\}\}/g;

/** A slot's chip words: "first name", or "opener, by AI". */
export function slotWords(slot: { kind: "data" | "ai"; name: string }): string {
  const name = slotLabel(slot);
  return slot.kind === "ai" ? t("sequences.slot.ai", { name }) : name;
}

export function SlotText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(SLOT)) {
    const at = match.index;
    parts.push(text.slice(last, at));
    parts.push(
      <LetterSlot key={at}>
        {slotWords({ kind: match[1] === undefined ? "data" : "ai", name: match[2] ?? "" })}
      </LetterSlot>,
    );
    last = at + match[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}
