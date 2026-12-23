/** The contacts API (F-039), registered in `src/http/routes/index.ts` as `/v1/contacts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { editContactRoute } from "./edit-route.ts";
import { listEmailsRoute } from "./routes.ts";

export { setContactsClock } from "./routes.ts";

export const contactRoutes: readonly ApiRoute[] = [listEmailsRoute, editContactRoute];
