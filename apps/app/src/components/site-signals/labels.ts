/**
 * The words of each site signal (CR-141), as the API's catalog says them
 * (`@ce/core/site-signals`, whose values the app may not import). Keyed by
 * the client's code type, so a signal added to the API fails typecheck here
 * until it has words.
 */
import type { Schemas } from "@ce/client";

export type SignalCode = Schemas.SiteSignal["code"];

export interface SignalWords {
  readonly label: string;
  readonly absentLabel: string;
}

export const SIGNAL_WORDS: Readonly<Record<SignalCode, SignalWords>> = {
  google_ads: { label: "Has a Google Ads tag", absentLabel: "No Google Ads tag seen" },
  meta_pixel: { label: "Has a Meta pixel", absentLabel: "No Meta pixel seen" },
  linkedin_insight: {
    label: "Has a LinkedIn Insight tag",
    absentLabel: "No LinkedIn Insight tag seen",
  },
  tiktok_pixel: { label: "Has a TikTok pixel", absentLabel: "No TikTok pixel seen" },
  online_booking: { label: "Takes bookings online", absentLabel: "No online booking seen" },
  live_chat: { label: "Has live chat on the site", absentLabel: "No live chat seen" },
  hiring_board: { label: "Hiring (links a job board)", absentLabel: "No job board linked" },
  wordpress: { label: "Site on WordPress", absentLabel: "Not on WordPress" },
  shopify: { label: "Store on Shopify", absentLabel: "Not on Shopify" },
  wix: { label: "Site on Wix", absentLabel: "Not on Wix" },
  squarespace: { label: "Site on Squarespace", absentLabel: "Not on Squarespace" },
  webflow: { label: "Site on Webflow", absentLabel: "Not on Webflow" },
  hubspot: { label: "Uses HubSpot", absentLabel: "No HubSpot seen" },
  tag_manager: { label: "Uses Google Tag Manager", absentLabel: "No Google Tag Manager seen" },
};

export const SIGNAL_CODES = Object.keys(SIGNAL_WORDS) as SignalCode[];

/** The label of a code the API answered; the code itself for one this app does not know. */
export function signalLabel(code: string): string {
  return code in SIGNAL_WORDS ? SIGNAL_WORDS[code as SignalCode].label : code;
}
