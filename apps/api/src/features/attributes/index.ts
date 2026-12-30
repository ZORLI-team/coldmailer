/**
 * Attributes (CR-127): named values the workspace records about a company,
 * a contact or one of its members, each defined once with a key that says
 * what it holds, a title and what it means to the AI.
 *
 * - `attributeRoutes` define them and set their values under `/v1/attributes`;
 * - `attributeSource` fills the drafting context's attributes layer, and
 *   `attributesLayerOf` the first-touch writer's (CR-128);
 * - `accountAttributes` adds them to a company's account (CR-124).
 */
export { accountAttributes } from "./account.ts";
export { valueOfCell } from "./cells.ts";
export { ATTRIBUTE_ERRORS } from "./errors.ts";
export { attributeFilterOf, attributeQuery, type AttributeQuery } from "./filter.ts";
export { attributeRoutes } from "./http/index.ts";
export { accountAttributesSchema } from "./http/schemas.ts";
export { attributeSource, attributesLayerOf, type AttributeRecords } from "./source.ts";
export { definitionsOf, type DefinitionRow } from "./store.ts";
export { checkValue, choicesProblem, isAttributeKey, valueText } from "./validate.ts";
