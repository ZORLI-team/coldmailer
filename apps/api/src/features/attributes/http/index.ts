/** The attribute routes (CR-127), registered under `/v1/attributes`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  archiveAttributeRoute,
  createAttributeRoute,
  listAttributesRoute,
  restoreAttributeRoute,
  updateAttributeRoute,
} from "./definition-routes.ts";
import {
  clearAttributeValueRoute,
  getAttributeValuesRoute,
  setAttributeValueRoute,
} from "./value-routes.ts";

export const attributeRoutes: readonly ApiRoute[] = [
  listAttributesRoute,
  createAttributeRoute,
  updateAttributeRoute,
  archiveAttributeRoute,
  restoreAttributeRoute,
  getAttributeValuesRoute,
  setAttributeValueRoute,
  clearAttributeValueRoute,
];
