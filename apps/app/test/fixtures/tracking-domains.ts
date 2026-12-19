/** Settings: tracking domains' fake answers (T-057, CR-145). Fake hostnames only. */
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const LIST = `GET ${API}/v1/tracking-domains`;
export const ADD = `POST ${API}/v1/tracking-domains`;
export const SETUP = `GET ${API}/v1/tracking-domains/setup`;
export const SAVE_SETUP = `PUT ${API}/v1/tracking-domains/setup`;
export const TRACKING_SETTING = `GET ${API}/v1/settings/tracking`;
export const SAVE_TRACKING = `PUT ${API}/v1/settings/tracking`;
export const TARGET = "track.coldmailer.example";
export const ID = "dom_01JD0000000000000000000001";

export function domain(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    hostname: "track.brightside.example",
    websiteUrl: "https://brightside.example",
    status: "pending",
    problem: "cname_pending",
    hostnameStatus: "pending",
    certificateStatus: "pending_validation",
    checkedAt: 1,
    activeSince: null,
    pausedSince: null,
    cname: { type: "CNAME", host: "track.brightside.example", value: TARGET },
    tracking: false,
    ...overrides,
  };
}

export function list(items: unknown[], configured = true) {
  return { items, max: 5, setup: { configured, cnameTarget: configured ? TARGET : null } };
}

export const TRACKING = {
  enabled: false,
  opens: false,
  clicks: false,
  untrackedLinks: [],
  retentionDays: 90,
};

export function trackingSetting(value: Record<string, unknown>, version = 0) {
  return {
    setting: {
      section: "tracking",
      scope: "workspace",
      layer: "workspace",
      value,
      source: version === 0 ? "default" : "workspace",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

export function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, list([])),
    [TRACKING_SETTING]: () => json(200, trackingSetting(TRACKING)),
    ...extra,
  };
}
