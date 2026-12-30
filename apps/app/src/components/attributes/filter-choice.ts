/** Which saved detail a list is kept to (CR-261), and how the API is asked for it. */
export interface AttributeChoice {
  /** The attribute's id; null keeps everything. */
  readonly attribute: string | null;
  /** Only those without a value. */
  readonly notSet: boolean;
  /** A choice, yes or no, or part of a text; empty for any value. */
  readonly value: string;
  /** For a number, as typed; empty for no bound. */
  readonly atLeast: string;
  readonly atMost: string;
}

export const ANY_ATTRIBUTE: AttributeChoice = Object.freeze({
  attribute: null,
  notSet: false,
  value: "",
  atLeast: "",
  atMost: "",
});

export function attributeQueryOf(choice: AttributeChoice) {
  const { attribute, notSet, value, atLeast, atMost } = choice;
  if (attribute === null) return {};
  if (notSet) return { withoutAttribute: attribute };
  return {
    attribute,
    ...(value === "" ? {} : { attributeValue: value }),
    ...(atLeast === "" ? {} : { attributeAtLeast: Number(atLeast) }),
    ...(atMost === "" ? {} : { attributeAtMost: Number(atMost) }),
  };
}
