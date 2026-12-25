/** An agent's fields (CR-185) as the answer the first email's checks read. */
import { ANGLE_CLAIMS_MAX } from "@ce/core/constants";
import {
  FIRST_EMAIL_SLOTS,
  FOLLOW_UP_SLOTS,
  thinkingIn,
  type TaskAnswers,
  type TaskCell,
} from "@ce/core/tasks";
import type { AngleAnswer, AngleAnswerClaim } from "../../angles/index.ts";

const said = (cell: TaskCell | undefined): string => (typeof cell === "string" ? cell.trim() : "");

const textIn = (answers: TaskAnswers, name: string): string => {
  const value = answers[name]?.value;
  return typeof value === "string" ? value.trim() : "";
};

/** The stated facts, a statement with several sources as one claim. */
function claimsIn(answers: TaskAnswers): AngleAnswerClaim[] {
  const rows = answers["facts"]?.value;
  if (!Array.isArray(rows)) return [];
  const claims = new Map<string, AngleAnswerClaim>();
  for (const row of rows) {
    if (typeof row === "string") continue;
    const text = said(row["claim"]);
    if (text === "") continue;
    const about = said(row["about"]).toLowerCase() === "product" ? "product" : "prospect";
    const label = said(row["label"]).toUpperCase();
    const key = `${about}:${text}`;
    const claim = claims.get(key) ?? { text, about, sources: [] };
    claims.set(key, {
      ...claim,
      sources:
        label === "" ? claim.sources : [...claim.sources, { label, quote: said(row["quote"]) }],
    });
  }
  return [...claims.values()].slice(0, ANGLE_CLAIMS_MAX);
}

export function angleAnswerIn(answers: TaskAnswers): AngleAnswer {
  return {
    use_case: textIn(answers, "use_case"),
    pain: textIn(answers, "pain"),
    slots: [
      ...FIRST_EMAIL_SLOTS,
      ...FOLLOW_UP_SLOTS.filter((name) => textIn(answers, name) !== ""),
    ].map((name) => ({ name, text: textIn(answers, name) })),
    claims: claimsIn(answers),
    ...thinkingIn(answers),
  };
}
