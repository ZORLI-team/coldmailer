// T-088: Settings: developers' "Connect an agent" card (CR-110) in jsdom:
// the MCP URL to copy, whether agent sign-in is ready, and what an agent
// can and cannot do (it never approves or sends). Fake values only.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const CONNECTION = `GET ${API}/v1/mcp/connection`;
const ENDPOINT = `${API}/mcp`;

beforeEach(() => {
  resetSdk();
  setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
});

function routes(connection: Routes[string]): Routes {
  return {
    ...readyRoutes(),
    [`GET ${API}/v1/webhook-endpoints`]: () => json(200, { items: [], events: [] }),
    [`GET ${API}/v1/api-keys`]: () => json(200, { items: [], roles: [] }),
    [CONNECTION]: connection,
  };
}

async function card(): Promise<HTMLElement> {
  renderAppAt("/settings/developers");
  return await screen.findByRole("region", { name: "Connect an agent" });
}

describe("Settings: developers, Connect an agent", () => {
  it("T-088 shows the MCP URL to copy and that agent sign-in is ready", async () => {
    installNetwork(routes(() => json(200, { endpoint: ENDPOINT, ready: true, problem: null })));
    const region = await card();
    const url = await within(region).findByRole("textbox", { name: "MCP URL" });
    expect(url).toHaveProperty("value", ENDPOINT);
    expect(within(region).getByText("Agent sign-in is ready")).toBeTruthy();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(within(region).getByRole("button", { name: "Copy URL" }));
    expect(writeText).toHaveBeenCalledWith(ENDPOINT);
    const found = await axe.run(region, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(found.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("T-088 says an agent drafts but never approves or sends: a person approves every reply", async () => {
    installNetwork(routes(() => json(200, { endpoint: ENDPOINT, ready: true, problem: null })));
    const region = await card();
    await within(region).findByText("What an agent can do");
    expect(within(region).getByText(/create one in a thread that has none/)).toBeTruthy();
    expect(within(region).getByText("What an agent cannot do")).toBeTruthy();
    expect(within(region).getByText(/Approve, send, undo or discard a reply/)).toBeTruthy();
  });

  it("T-089 says an agent sets up and runs outreach, but never starts email, takes a mailbox password or changes admin settings", async () => {
    installNetwork(routes(() => json(200, { endpoint: ENDPOINT, ready: true, problem: null })));
    const region = await card();
    await within(region).findByText("What an agent can do");
    expect(within(region).getByText(/Set up outreach: start connecting a Google/)).toBeTruthy();
    expect(within(region).getByText(/create and change draft campaigns/)).toBeTruthy();
    expect(within(region).getByText(/launch or resume a campaign/)).toBeTruthy();
    expect(within(region).getByText(/Receive a mailbox password/)).toBeTruthy();
    expect(within(region).getByText(/Change admin settings/)).toBeTruthy();
  });

  it("T-088 says when agent sign-in is not ready, and why", async () => {
    installNetwork(
      routes(() =>
        json(200, {
          endpoint: ENDPOINT,
          ready: false,
          problem: {
            code: "mcp.endpoint_unavailable",
            message: "The MCP endpoint did not answer.",
          },
        }),
      ),
    );
    const region = await card();
    await within(region).findByText("Agent sign-in is not ready");
    expect(within(region).getByText(/The MCP endpoint did not answer\./)).toBeTruthy();
  });

  it("CL-UI-04 T-088 shows a problem when the check cannot be read", async () => {
    installNetwork(routes(() => apiError(403, "auth.forbidden")));
    const region = await card();
    expect(await within(region).findByRole("alert")).toBeTruthy();
  });
});
