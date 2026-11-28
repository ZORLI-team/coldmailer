/**
 * The account routes (CR-124), under `/v1/companies/{id}/account`; the
 * companies routes (`import/http/index.ts`) include them, as they include
 * archiving.
 */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  addRelationshipRoute,
  getAccountRoute,
  removeIntroductionRoute,
  removeRelationshipRoute,
} from "./account-routes.ts";
import {
  addCommitmentRoute,
  removeCommitmentRoute,
  updateCommitmentRoute,
} from "./commitment-routes.ts";
import { addNoteRoute, removeNoteRoute, updateNoteRoute } from "./note-routes.ts";
import { rereadRoute } from "./reread-route.ts";
import { timelineRoute } from "./timeline-route.ts";
import {
  dismissSuggestionRoute,
  keepSuggestionRoute,
  listSuggestionsRoute,
} from "./suggestion-routes.ts";

export const accountRoutes: readonly ApiRoute[] = [
  // Static before `/{id}`: re-reading old memory (CR-131) is the workspace's, not a company's.
  rereadRoute,
  getAccountRoute,
  addCommitmentRoute,
  updateCommitmentRoute,
  removeCommitmentRoute,
  addNoteRoute,
  updateNoteRoute,
  removeNoteRoute,
  addRelationshipRoute,
  removeRelationshipRoute,
  removeIntroductionRoute,
  listSuggestionsRoute,
  keepSuggestionRoute,
  dismissSuggestionRoute,
  timelineRoute,
];
