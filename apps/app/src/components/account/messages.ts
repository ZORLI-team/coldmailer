/**
 * The words of the account section (CR-124), shown on the company page and
 * beside an inbox thread. They load with those screens' chunks instead of
 * messages/en.json. `aw` fills `{name}` placeholders as `t` does.
 */
import type { CommitmentKind } from "@ce/core/kinds";
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type AccountWord = keyof typeof words;

export const aw = wordsOf(words);

/** The word for what was said to a company: a price, a promise. */
export const kindWord = (kind: CommitmentKind): AccountWord => `account.kind.${kind}`;
