/**
 * What a company's fit can be (F-038): accepted or rejected by the
 * persona's hard rules or by the checked answers of an agent's research
 * (CR-185), or unscored, when a person reviews it first. The persona's
 * boosted site signals add points to a score (CR-141).
 */
import { SITE_SIGNAL_BOOST_POINTS } from "@ce/core/constants";
import { signalWords, type FitCompany, type FitPersona, type FitTurnAwayRule } from "@ce/core/fit";

/** What the rules read of a persona version. */
export type ScorePersona = FitPersona & {
  readonly siteSignals?: {
    readonly required: readonly string[];
    readonly excluded: readonly string[];
    readonly boosted: readonly string[];
  };
};

export type FitDecision =
  | {
      readonly status: "rejected";
      readonly source: "rules";
      readonly rule: FitTurnAwayRule;
      readonly reason: string;
    }
  | {
      readonly status: "accepted" | "rejected";
      readonly source: "answers";
      readonly score?: number;
      readonly rule?: FitTurnAwayRule;
      readonly reason: string;
    }
  | { readonly status: "unscored"; readonly source: "rules"; readonly reason: string };

/**
 * The points the persona's boosted site signals add (CR-141):
 * SITE_SIGNAL_BOOST_POINTS for each one the company's pages showed, and the
 * note the reason gets ("+10 for Has a Google Ads tag.").
 */
export function signalBoost(
  boosted: readonly string[],
  seen: FitCompany["siteSignals"],
): { points: number; note: string } {
  const shown = boosted.filter((code) => seen?.present.includes(code) === true);
  const points = shown.length * SITE_SIGNAL_BOOST_POINTS;
  const labels = shown.map((code) => signalWords(code, true, seen)).join(", ");
  return { points, note: points === 0 ? "" : `+${String(points)} for ${labels}.` };
}
