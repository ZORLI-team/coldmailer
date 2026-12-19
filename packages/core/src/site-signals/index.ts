/**
 * `@ce/core/site-signals` (CR-141): the catalog of concrete facts a
 * company's own pages show (ad tags, booking and chat widgets, job boards,
 * site builders) and their detection over the HTML research stores. Signals
 * target companies (a filter, present or absent) and give the first email
 * a cited opener; absences are never claimed.
 */
export {
  isSiteSignalCode,
  SITE_SIGNAL_CODES,
  SITE_SIGNAL_GROUPS,
  SITE_SIGNALS,
  siteSignalOf,
} from "./catalog.ts";
export type { SiteSignalDefinition, SiteSignalGroup } from "./catalog.ts";
export { detectSiteSignals, quoteAround } from "./detect.ts";
export type { SignalObservation, SignalPage, SignalReading, SignalSource } from "./detect.ts";
