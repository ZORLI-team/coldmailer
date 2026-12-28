/** The Sending domains screen's fake answers (T-028, CR-145). Fake domains only. */
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const LIST = `GET ${API}/v1/domains`;
export const ADD = `POST ${API}/v1/domains`;
export const SETTING = `GET ${API}/v1/settings/sending_domains`;
export const SAVE_SETTING = `PUT ${API}/v1/settings/sending_domains`;
export const PASSING_ID = "dom_01JD0000000000000000000001";
export const FAILING_ID = "dom_01JD0000000000000000000002";

export const pass = (kind: string) => ({
  kind,
  status: "pass",
  problem: null,
  warning: null,
  found: [],
  selector: null,
  fix: null,
});

export function domain(overrides: Record<string, unknown> = {}) {
  return {
    id: PASSING_ID,
    domain: "getbrightside.example",
    status: "passing",
    dkimSelector: null,
    checkedAt: 1,
    failingSince: null,
    main: false,
    sendsPaused: false,
    mailboxes: { addresses: ["hello@getbrightside.example"], max: 3 },
    delivery: {
      windowDays: 30,
      sent: 412,
      bounced: 0,
      refused: 5,
      softBounced: 0,
      complained: 0,
    },
    blocklists: [{ list: "nordspam", status: "clear" }],
    records: ["mx", "spf", "dkim", "dmarc"].map(pass),
    ...overrides,
  };
}

export const FAILING = domain({
  id: FAILING_ID,
  domain: "trybrightside.example",
  status: "failing",
  sendsPaused: true,
  mailboxes: { addresses: ["sam@trybrightside.example", "alex@trybrightside.example"], max: 3 },
  records: [
    pass("mx"),
    pass("spf"),
    pass("dkim"),
    {
      kind: "dmarc",
      status: "missing",
      problem: null,
      found: [],
      selector: null,
      fix: {
        type: "TXT",
        host: "_dmarc.trybrightside.example",
        value: "v=DMARC1; p=none",
        writable: true,
      },
    },
  ],
});

export function list(overrides: Record<string, unknown> = {}) {
  return {
    items: [domain(), FAILING],
    suggestions: ["brightside.com"],
    mainDomain: null,
    cloudflare: { connected: false, masked: null },
    ...overrides,
  };
}

export function setting(mainDomain: string | null, version = 0) {
  return {
    setting: {
      section: "sending_domains",
      scope: "workspace",
      layer: "workspace",
      value: { mainDomain },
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
    [LIST]: () => json(200, list()),
    [SETTING]: () => json(200, setting(null)),
    ...extra,
  };
}
