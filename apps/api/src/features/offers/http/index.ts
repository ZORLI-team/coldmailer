/** The offers API (F-033), registered in `src/http/routes/index.ts` at `/v1/offers`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { addAnswerRoute, removeAnswerRoute } from "./answer-routes.ts";
import { draftOfferRoute } from "./draft-route.ts";
import {
  createOfferRoute,
  getOfferRoute,
  listOffersRoute,
  saveOfferRoute,
} from "./offer-routes.ts";

export { OFFERS_UPDATE } from "./context.ts";

export const offerRoutes: readonly ApiRoute[] = [
  listOffersRoute,
  createOfferRoute,
  draftOfferRoute,
  getOfferRoute,
  saveOfferRoute,
  addAnswerRoute,
  removeAnswerRoute,
];
