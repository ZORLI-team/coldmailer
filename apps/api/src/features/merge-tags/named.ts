/** The slots of an email that is only shown: one without a value reads as its name in brackets. */
import { slotsOf, type SlotValues } from "@ce/core/templates";

export type SlotTexts = Record<string, string | null>;

export interface ShownValues {
  readonly data: SlotValues;
  readonly ai: SlotValues;
}

/** Every slot of the texts given something to show: its value, else its name in brackets. */
export function namedWhenEmpty(
  texts: readonly string[],
  values: ShownValues,
  aiName: (name: string) => string = (name) => `[${name}]`,
): { data: SlotTexts; ai: SlotTexts } {
  const texted = (from: SlotValues): SlotTexts =>
    Object.fromEntries(Object.entries(from).map(([name, value]) => [name, value ?? null]));
  const data = texted(values.data);
  const ai = texted(values.ai);
  for (const slot of slotsOf(...texts)) {
    const known = slot.kind === "ai" ? ai : data;
    if ((known[slot.name] ?? "") !== "" || !slot.required) continue;
    known[slot.name] = slot.kind === "ai" ? aiName(slot.name) : `[${slot.name}]`;
  }
  return { data, ai };
}
