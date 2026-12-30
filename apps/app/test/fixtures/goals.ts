/** The goals every workspace starts with (CR-255), as the API answers them, and one of its own. */
import { API, json, type Routes } from "./fake-api.ts";

export const GOALS = `GET ${API}/v1/goals`;
export const ARCHIVED_GOALS = `GET ${API}/v1/goals?archived=true`;

const asMade = { ready: true, archivedAt: null, changedBy: null, changedAt: null };

const said = (key: string, name: string) => ({ key, name, check: null, checkEveryDays: null });
const seen = (key: string, name: string) => ({
  ...{ key, name },
  check: "Open their page and look for us.",
  checkEveryDays: 7,
});
const goal = (key: string, name: string, want: string, wins: unknown[]) => ({
  ...{ key, name, want, wins },
  sells: key === "sell",
  lookFor: "what makes them right for it",
  keeps: [],
  ...asMade,
});

export const READY = [
  goal("sell", "Sell", "them to buy what the offer describes", [
    said("customer", "Became a customer"),
  ]),
  goal("partner", "Partnership", "a partnership with them", [
    said("agreed", "Agreed to partner"),
    seen("listed", "They list us"),
  ]),
  goal("mention", "Mention or link", "them to mention or link to us", [
    said("agreed", "Said yes to a mention"),
    seen("live", "The mention is live"),
  ]),
  goal("collaborate", "Collaboration", "to make something together", [
    said("agreed", "Agreed to make something"),
  ]),
  goal("affiliate", "Affiliate", "them to recommend us", [
    said("joined", "Joined as an affiliate"),
  ]),
];

export function podcast(overrides: Record<string, unknown> = {}) {
  return {
    key: "podcast_guest",
    name: "Podcast guest",
    sells: false,
    want: "them to have us as a guest on their podcast",
    lookFor: "a podcast about running an agency that takes guests",
    wins: [
      { key: "booked", name: "Recording booked", check: null, checkEveryDays: null },
      {
        key: "live",
        name: "The episode is out",
        check: "Open the podcast's page and find an episode with us.",
        checkEveryDays: 14,
      },
    ],
    keeps: [],
    ready: false,
    archivedAt: null,
    changedBy: "u1",
    changedAt: 1,
    ...overrides,
  };
}

export function goalRoutes(
  items: readonly unknown[] = READY,
  archived: readonly unknown[] = [],
): Routes {
  return {
    [GOALS]: () => json(200, { items, next: null }),
    [ARCHIVED_GOALS]: () => json(200, { items: archived, next: null }),
  };
}
