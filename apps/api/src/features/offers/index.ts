/**
 * Offers (F-033): what the workspace sells, shared within the workspace and
 * versioned (`versions.ts`), its approved answers (`answers.ts`), most saved
 * from the inbox composer, and the agent that drafts an offer from the
 * product page (`draft.ts`, `page/`). The routes are in `./http/`. Reply
 * drafts read the offer through the drafting source in `source.ts`
 * (`draftingSources.define("offer", "offers", offerSource)`, from the route
 * registry). For the features that follow: campaigns (T-053) name the
 * offer they sell, and the source then reads that one; personas (T-044)
 * name their offer by id.
 */
export { addAnswer, removeAnswer, type AnswerInput } from "./answers.ts";
export { draftOffer, offerDraftSchema, type OfferDraft } from "./draft.ts";
export { OFFER_ERRORS } from "./errors.ts";
export { offerRoutes, OFFERS_UPDATE } from "./http/index.ts";
export { offerPageFetch, setOfferPageFetch, type PageFetch } from "./network.ts";
export { OFFER_DRAFT_PROMPT_VERSION } from "./prompts/offer-draft-v1.ts";
export { offerFacts, offerLayer, offerSource } from "./source.ts";
export {
  createOffer,
  offerDefinition,
  saveOfferVersion,
  type OfferContent,
  type OfferDefinition,
} from "./versions.ts";
