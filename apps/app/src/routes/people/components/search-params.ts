/**
 * What the People screen keeps in its address (CR-204): the stage and the
 * search, so Home and a campaign can link to one stage. Read before the
 * screen is loaded, so it imports nothing but the stages.
 */
import { PERSON_STAGES, type PersonStage } from "../../../components/places/stage-lists.ts";

export interface PeopleSearch {
  readonly stage?: PersonStage | undefined;
  readonly q?: string | undefined;
}

/** Reads the address; anything that is not one of ours is left out. */
export function parsePeopleSearch(search: Record<string, unknown>): PeopleSearch {
  const q = typeof search["q"] === "string" ? search["q"].trim() : "";
  return {
    stage: PERSON_STAGES.find((stage) => stage === search["stage"]),
    q: q === "" ? undefined : q,
  };
}
