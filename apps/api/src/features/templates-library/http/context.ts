/**
 * The template library routes' context for one request: the signed-in
 * member, the event runtime, and the library read through the BuildBase
 * facade's Collections client with the service credential, cached in KV
 * for TEMPLATE_LIBRARY_CACHE_SECONDS unless BuildBase names its own max-age.
 * Listing needs `resources.read`; copying a persona template needs
 * `offers.update` and a sequence template `campaigns.launch`, the keys that
 * create personas and sequences by hand (docs/permissions.md).
 */
import { TEMPLATE_LIBRARY_CACHE_SECONDS } from "@ce/core/constants";
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { collectionsOf } from "../../../platform/buildbase/index.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { runtimeOn } from "../../sequences/deps.ts";
import { templateLibrary } from "../library.ts";

export const RESOURCES_READ = "resources.read";
export const PERSONAS_UPDATE = "offers.update";
export const CAMPAIGNS_LAUNCH = "campaigns.launch";

export async function libraryOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const logger = c.get("logger");
  const reader = await collectionsOf(c.env, logger, {
    freshSeconds: TEMPLATE_LIBRARY_CACHE_SECONDS,
  });
  return { member, logger, library: templateLibrary(reader), runtime: runtimeOn(c.env) };
}
