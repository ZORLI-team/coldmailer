// T-040 (CR-043): a Google app with a Pub/Sub topic shows the push endpoint
// its push subscription delivers to, on the same API as the redirect URI.
// Without a topic, and for Microsoft, there is none.
import { describe, expect, it } from "vitest";
import {
  added,
  admin,
  googleApp,
  microsoftApp,
  newWorkspace,
  send,
  useProviderAppsApi,
} from "./fixtures/provider-apps-api.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";
const TOPIC = "projects/acme-mail/topics/gmail-push";

describe("the Gmail push endpoint", () => {
  it("AC-F019-2 a Google app with a Pub/Sub topic shows where its subscription pushes", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const push = await added(await send("POST", PATH, as, googleApp({ pubsubTopic: TOPIC })));
    expect(push["pushEndpoint"]).toBe(`https://api.example.com/v1/webhooks/gmail/${ws}/${push.id}`);
    const plain = await added(await send("POST", PATH, as, googleApp()));
    expect(plain["pushEndpoint"]).toBeNull();
    const microsoft = await added(await send("POST", PATH, as, microsoftApp()));
    expect(microsoft["pushEndpoint"]).toBeNull();
    const cleared = await send("PATCH", `${PATH}/${push.id}`, as, { pubsubTopic: null });
    expect(await cleared.json()).toMatchObject({ providerApp: { pushEndpoint: null } });
  });
});
