/**
 * Pages outside this app the wizard links to (T-091): the Cloudflare
 * dashboard (logs and secrets), BuildBase, and the project's self-hosting
 * guide every instance is set up from. Addresses of this deployment never
 * live here: they come from its configuration. The guide is in the
 * repository the brand config names (@ce/brand, CR-120).
 */
import { docsUrl } from "@ce/brand";

export const CLOUDFLARE_DASHBOARD = "https://dash.cloudflare.com/";
export const BUILDBASE_SITE = "https://www.buildbase.app/";
export const GUIDE_URL = docsUrl("docs/self-hosting/README.md");
