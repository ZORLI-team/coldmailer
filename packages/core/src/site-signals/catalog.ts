/**
 * The site signal catalog (CR-141): concrete facts a company's own pages
 * show, found in the HTML research already stores, with no request of
 * their own. Each signal is a presence: the tag, script or link that
 * matched is its quote. "Has no online booking" is the same signal seen
 * as absent on every page read; it may target a company, never be claimed
 * in an email (an absence can be wrong: a widget can load late or sit on a
 * page research did not read).
 *
 * `quotable` says whether the first email may use the signal, citing its
 * quote. Site builders and tag managers are not: they help pick companies,
 * not start a conversation. Nor are ad tags (CR-170): a tag shows that it
 * is installed, not that ads are running.
 */

export const SITE_SIGNAL_GROUPS = ["ads", "booking", "chat", "hiring", "stack"] as const;
export type SiteSignalGroup = (typeof SITE_SIGNAL_GROUPS)[number];

export interface SiteSignalDefinition {
  /** Lower snake_case, stable: stored and used in filters. */
  readonly code: string;
  readonly group: SiteSignalGroup;
  /** What the signal says, as a person reads it: "Has a Google Ads tag". */
  readonly label: string;
  /** What it says when absent, as a filter reads it: "No Google Ads seen". */
  readonly absentLabel: string;
  /** How it is found, in one plain line. */
  readonly description: string;
  /** Whether the first email may use it. */
  readonly quotable: boolean;
  /** Patterns over the page's HTML (case-insensitive); any one matching is a hit. */
  readonly patterns: readonly RegExp[];
}

const signal = (definition: SiteSignalDefinition): SiteSignalDefinition =>
  Object.freeze(definition);

export const SITE_SIGNALS: readonly SiteSignalDefinition[] = Object.freeze([
  signal({
    code: "google_ads",
    group: "ads",
    label: "Has a Google Ads tag",
    absentLabel: "No Google Ads tag seen",
    description: "A Google Ads conversion tag (AW-…) or googleadservices.com script on a page.",
    quotable: false,
    patterns: [/\bAW-\d{6,}\b/i, /googleadservices\.com/i, /googleads\.g\.doubleclick\.net/i],
  }),
  signal({
    code: "meta_pixel",
    group: "ads",
    label: "Has a Meta pixel",
    absentLabel: "No Meta pixel seen",
    description: "The Meta pixel: connect.facebook.net/…/fbevents.js or fbq('init').",
    quotable: false,
    patterns: [/connect\.facebook\.net\/[^"'\s]*fbevents\.js/i, /fbq\(\s*['"]init['"]/i],
  }),
  signal({
    code: "linkedin_insight",
    group: "ads",
    label: "Has a LinkedIn Insight tag",
    absentLabel: "No LinkedIn Insight tag seen",
    description: "LinkedIn's Insight tag: snap.licdn.com or _linkedin_partner_id.",
    quotable: false,
    patterns: [/snap\.licdn\.com\/li\.lms-analytics/i, /_linkedin_partner_id/i],
  }),
  signal({
    code: "tiktok_pixel",
    group: "ads",
    label: "Has a TikTok pixel",
    absentLabel: "No TikTok pixel seen",
    description: "TikTok's pixel: analytics.tiktok.com.",
    quotable: false,
    patterns: [/analytics\.tiktok\.com\/i18n\/pixel/i, /ttq\.load\(/i],
  }),
  signal({
    code: "online_booking",
    group: "booking",
    label: "Takes bookings online",
    absentLabel: "No online booking seen",
    description:
      "A booking or scheduling widget or link: Calendly, Acuity, Square Appointments, Booksy, Vagaro, Fresha, Mindbody, Setmore, SimplyBook, Zocdoc, Jane, OpenTable, Resy, Cal.com.",
    quotable: true,
    patterns: [
      /calendly\.com\//i,
      /acuityscheduling\.com/i,
      /squareup\.com\/appointments/i,
      /app\.squarespacescheduling\.com/i,
      /booksy\.com\//i,
      /vagaro\.com\//i,
      /fresha\.com\//i,
      /mindbodyonline\.com/i,
      /setmore\.com/i,
      /simplybook\.(?:me|it)/i,
      /zocdoc\.com\//i,
      /\.janeapp\.com/i,
      /opentable\.com\//i,
      /resy\.com\//i,
      /\bcal\.com\/[a-z0-9]/i,
    ],
  }),
  signal({
    code: "live_chat",
    group: "chat",
    label: "Has live chat on the site",
    absentLabel: "No live chat seen",
    description: "A chat widget: Intercom, Drift, Crisp, Tawk.to, Zendesk, LiveChat, Tidio, Olark.",
    quotable: true,
    patterns: [
      /widget\.intercom\.io/i,
      /intercomSettings/i,
      /js\.driftt\.com/i,
      /client\.crisp\.chat/i,
      /embed\.tawk\.to/i,
      /static\.zdassets\.com\/ekr/i,
      /cdn\.livechatinc\.com/i,
      /code\.tidio\.co/i,
      /static\.olark\.com/i,
    ],
  }),
  signal({
    code: "hiring_board",
    group: "hiring",
    label: "Hiring (links a job board)",
    absentLabel: "No job board linked",
    description:
      "A link to a public job board: Greenhouse, Lever, Ashby, Workable, Recruitee, SmartRecruiters, BambooHR.",
    quotable: true,
    patterns: [
      /boards\.greenhouse\.io\//i,
      /job-boards\.greenhouse\.io\//i,
      /jobs\.lever\.co\//i,
      /jobs\.ashbyhq\.com\//i,
      /apply\.workable\.com\//i,
      /\.recruitee\.com/i,
      /jobs\.smartrecruiters\.com\//i,
      /\.bamboohr\.com\/careers/i,
    ],
  }),
  signal({
    code: "wordpress",
    group: "stack",
    label: "Site on WordPress",
    absentLabel: "Not on WordPress",
    description: "WordPress paths (wp-content, wp-includes) in the page.",
    quotable: false,
    patterns: [/\/wp-content\//i, /\/wp-includes\//i],
  }),
  signal({
    code: "shopify",
    group: "stack",
    label: "Store on Shopify",
    absentLabel: "Not on Shopify",
    description: "Shopify's CDN (cdn.shopify.com) in the page.",
    quotable: false,
    patterns: [/cdn\.shopify\.com/i],
  }),
  signal({
    code: "wix",
    group: "stack",
    label: "Site on Wix",
    absentLabel: "Not on Wix",
    description: "Wix's static files (static.wixstatic.com, parastorage.com) in the page.",
    quotable: false,
    patterns: [/static\.wixstatic\.com/i, /static\.parastorage\.com/i],
  }),
  signal({
    code: "squarespace",
    group: "stack",
    label: "Site on Squarespace",
    absentLabel: "Not on Squarespace",
    description: "Squarespace's static files (static1.squarespace.com) in the page.",
    quotable: false,
    patterns: [/static1\.squarespace\.com/i, /assets\.squarespace\.com/i],
  }),
  signal({
    code: "webflow",
    group: "stack",
    label: "Site on Webflow",
    absentLabel: "Not on Webflow",
    description: "Webflow's files (website-files.com, data-wf-site) in the page.",
    quotable: false,
    patterns: [/website-files\.com/i, /data-wf-site=/i],
  }),
  signal({
    code: "hubspot",
    group: "stack",
    label: "Uses HubSpot",
    absentLabel: "No HubSpot seen",
    description: "HubSpot's tracking or forms scripts (js.hs-scripts.com, js.hsforms.net).",
    quotable: false,
    patterns: [/js\.hs-scripts\.com/i, /js\.hsforms\.net/i, /js\.hs-analytics\.net/i],
  }),
  signal({
    code: "tag_manager",
    group: "stack",
    label: "Uses Google Tag Manager",
    absentLabel: "No Google Tag Manager seen",
    description:
      "Google Tag Manager (googletagmanager.com/gtm.js, GTM-…). Ad tags it loads are not in the page, so ads may run unseen.",
    quotable: false,
    patterns: [/googletagmanager\.com\/gtm\.js/i, /\bGTM-[A-Z0-9]{4,9}\b/],
  }),
]);

const BY_CODE = new Map(SITE_SIGNALS.map((each) => [each.code, each]));

/** The codes of every signal in the catalog. */
export const SITE_SIGNAL_CODES: readonly string[] = Object.freeze(
  SITE_SIGNALS.map((each) => each.code),
);

/** The signal with this code, or null for a code the catalog does not hold. */
export function siteSignalOf(code: string): SiteSignalDefinition | null {
  return BY_CODE.get(code) ?? null;
}

/** Whether `code` names a signal in the catalog. */
export function isSiteSignalCode(code: string): boolean {
  return BY_CODE.has(code);
}
