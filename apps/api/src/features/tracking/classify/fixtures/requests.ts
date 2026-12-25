/**
 * Labelled request fixtures for the classifier (F-047): opens and clicks as
 * tracking hosts record them, each with the label and reason a person
 * would give it (docs/REFERENCE.md, Tracking labels). Times are ms after
 * the message was sent at SENT_AT. User agents are typical of each client;
 * networks are public AS numbers (AS7922 and AS3320 are home and business
 * access networks). No real person's request.
 */
import type { TrackingLabel, TrackingLabelReason } from "@ce/core/tracking-signals";
import { MS_PER_SECOND } from "@ce/core/time";
import type { TrackingHit } from "../rules.ts";

export const SENT_AT = Date.UTC(2026, 10, 19, 9, 0, 0);
const MINUTE = 60 * MS_PER_SECOND;

export const AGENTS = Object.freeze({
  safari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
  chrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  firefox: "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
  appleMail:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  applePrivacy: "Mozilla/5.0",
  googleProxy:
    "Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)",
  outlook: "Microsoft Office/16.0 (Windows NT 10.0; Microsoft Outlook 16.0.17928; Pro)",
  pythonRequests: "python-requests/2.32.3",
  headless:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0.0.0 Safari/537.36",
  slack: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
});

export interface LabelledRequest {
  readonly name: string;
  readonly hit: TrackingHit;
  /** The message's other opens and clicks. */
  readonly others?: readonly TrackingHit[];
  readonly sentAt?: number | null;
  readonly label: TrackingLabel;
  readonly reason: TrackingLabelReason;
}

const HOME = 7922;
const BUSINESS = 3320;

function open(after: number, userAgent: string | null, asn: number | null, method = "GET") {
  return {
    kind: "open",
    method,
    userAgent,
    asn,
    linkPosition: null,
    occurredAt: SENT_AT + after,
  } as const;
}
function click(
  after: number,
  position: number,
  userAgent: string | null,
  asn: number | null,
  method = "GET",
) {
  return {
    kind: "click",
    method,
    userAgent,
    asn,
    linkPosition: position,
    occurredAt: SENT_AT + after,
  } as const;
}

export const LABELLED_REQUESTS: readonly LabelledRequest[] = Object.freeze([
  {
    name: "Apple Mail Privacy Protection fetches the image two seconds after delivery",
    hit: open(2 * MS_PER_SECOND, AGENTS.applePrivacy, 714),
    label: "machine",
    reason: "relay_at_delivery",
  },
  {
    name: "Apple Mail Privacy Protection fetches the image hours later",
    hit: open(3 * 60 * MINUTE, AGENTS.applePrivacy, 714),
    label: "likely_person",
    reason: "relay",
  },
  {
    name: "Gmail's image proxy fetches the image",
    hit: open(20 * MINUTE, AGENTS.googleProxy, 15169),
    label: "likely_person",
    reason: "image_proxy",
  },
  {
    name: "Gmail's image proxy fetches the image at delivery",
    hit: open(5 * MS_PER_SECOND, AGENTS.googleProxy, 15169),
    label: "likely_person",
    reason: "image_proxy",
  },
  {
    name: "Defender Safe Links clicks from Microsoft's network",
    hit: click(4 * MS_PER_SECOND, 1, AGENTS.chrome, 8075),
    label: "machine",
    reason: "vendor_network",
  },
  {
    name: "Mimecast checks a link an hour later",
    hit: click(60 * MINUTE, 1, AGENTS.chrome, 30031),
    label: "machine",
    reason: "vendor_network",
  },
  {
    name: "a scanner script follows a link",
    hit: click(30 * MINUTE, 2, AGENTS.pythonRequests, BUSINESS),
    label: "machine",
    reason: "scanner_user_agent",
  },
  {
    name: "a headless browser opens the image",
    hit: open(30 * MINUTE, AGENTS.headless, BUSINESS),
    label: "machine",
    reason: "scanner_user_agent",
  },
  {
    name: "a chat app unfurls a forwarded link",
    hit: click(2 * 60 * MINUTE, 1, AGENTS.slack, 14618),
    label: "machine",
    reason: "scanner_user_agent",
  },
  {
    name: "a HEAD request checks a link",
    hit: click(40 * MINUTE, 1, AGENTS.chrome, HOME, "HEAD"),
    label: "machine",
    reason: "head_request",
  },
  {
    name: "a request without a user agent",
    hit: open(40 * MINUTE, null, HOME),
    label: "machine",
    reason: "no_user_agent",
  },
  {
    name: "a browser clicks within seconds of delivery before any open",
    hit: click(6 * MS_PER_SECOND, 1, AGENTS.chrome, BUSINESS),
    label: "machine",
    reason: "click_before_open",
  },
  {
    name: "a click within seconds of delivery, after a privacy relay's open at delivery",
    hit: click(8 * MS_PER_SECOND, 1, AGENTS.chrome, BUSINESS),
    others: [open(2 * MS_PER_SECOND, AGENTS.applePrivacy, 714)],
    label: "machine",
    reason: "click_before_open",
  },
  {
    name: "a quick click right after a person opened the message",
    hit: click(30 * MS_PER_SECOND, 1, AGENTS.safari, HOME),
    others: [open(10 * MS_PER_SECOND, AGENTS.safari, HOME)],
    label: "likely_person",
    reason: "at_delivery",
  },
  {
    name: "two links clicked within a second",
    hit: click(20 * MINUTE + 800, 2, AGENTS.chrome, BUSINESS),
    others: [click(20 * MINUTE, 1, AGENTS.chrome, BUSINESS)],
    label: "machine",
    reason: "click_burst",
  },
  {
    name: "the same link clicked twice in a second",
    hit: click(20 * MINUTE + 800, 1, AGENTS.chrome, BUSINESS),
    others: [click(20 * MINUTE, 1, AGENTS.chrome, BUSINESS)],
    label: "person",
    reason: "browser",
  },
  {
    name: "two links clicked a minute apart",
    hit: click(21 * MINUTE, 2, AGENTS.firefox, HOME),
    others: [click(20 * MINUTE, 1, AGENTS.firefox, HOME)],
    label: "person",
    reason: "browser",
  },
  {
    name: "a browser on a home network clicks an hour after delivery",
    hit: click(60 * MINUTE, 1, AGENTS.safari, HOME),
    label: "person",
    reason: "browser",
  },
  {
    name: "Apple Mail on a phone opens the message without privacy protection",
    hit: open(2 * 60 * MINUTE, AGENTS.appleMail, HOME),
    label: "person",
    reason: "browser",
  },
  {
    name: "a browser on a business network opens the image inside the delivery burst",
    hit: open(30 * MS_PER_SECOND, AGENTS.chrome, BUSINESS),
    label: "likely_person",
    reason: "at_delivery",
  },
  {
    name: "Outlook on a desktop opens the image",
    hit: open(45 * MINUTE, AGENTS.outlook, BUSINESS),
    label: "likely_person",
    reason: "unknown_client",
  },
  {
    name: "an open when the send time is unknown",
    hit: open(5 * MS_PER_SECOND, AGENTS.chrome, HOME),
    sentAt: null,
    label: "person",
    reason: "browser",
  },
]);
