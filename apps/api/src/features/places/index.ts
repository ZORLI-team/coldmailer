/**
 * Where every person and company stands, and why (CR-204), so nothing that
 * was imported, held, skipped or stopped is out of sight. It only reads.
 */
import type { ApiRoute } from "../../http/registry.ts";
import { countPlacesRoute, listPeopleRoute } from "./http/routes.ts";

export { placesOfCompanies } from "./counts.ts";
export { freshPlaces, refreshStalePlaces } from "./refresh.ts";

export const placeRoutes: readonly ApiRoute[] = [listPeopleRoute, countPlacesRoute];
