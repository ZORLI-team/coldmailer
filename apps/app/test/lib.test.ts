// T-019: the guard, session, sign-in redirect, deployment and theming helpers.
import { ApiError, createApiClient } from "@ce/client";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { isOpenBeforeSetup, isPublicPath } from "../src/config/public-paths.ts";
import {
  buildBaseThemeCss,
  hexToHslTriplet,
  installBuildBaseTheme,
} from "../src/lib/buildbase-theme.ts";
import { waitsForSetup } from "../src/lib/deployment.ts";
import { guardRoute } from "../src/lib/guard.ts";
import { pendingRedirect, safePath } from "../src/lib/pending-redirect.ts";
import { createSessionStore, type SessionStore } from "../src/lib/session.ts";
import { initialsOf } from "../src/lib/workspace.ts";
import { sw } from "../src/routes/settings/components/messages.ts";
import { apiError, json, SESSION } from "./fixtures/fake-api.ts";

const READY = {
  status: "ready" as const,
  apiBaseUrl: "https://api.test",
  buildbase: { serverUrl: "https://bb.test", orgId: "0123456789abcdef01234567", clientId: "c" },
};
const SETUP = { status: "setup" as const, apiBaseUrl: "https://api.test" };

function sessions(get: SessionStore["get"]): SessionStore {
  return { get, set: () => undefined };
}

async function outcome(promise: Promise<void>): Promise<unknown> {
  return promise.then(
    () => "allowed",
    (thrown: unknown) => (isRedirect(thrown) ? thrown.options : thrown),
  );
}

function error(status: number, code: string, details: Record<string, string[]> = {}) {
  return new ApiError({ code, kind: "permanent", message: code, status, details });
}

describe("the route guard", () => {
  it("AC-F009-1 before setup opens only setup and the error pages", async () => {
    const get = vi.fn(() => Promise.resolve(null));
    for (const pathname of ["/inbox", "/sign-in", "/settings", "/"])
      expect(
        await outcome(
          guardRoute({ deployment: SETUP, session: sessions(get) }, { pathname, href: pathname }),
        ),
      ).toMatchObject({ to: "/setup" });
    for (const pathname of ["/setup", "/404", "/503/"])
      expect(
        await outcome(
          guardRoute({ deployment: SETUP, session: sessions(get) }, { pathname, href: pathname }),
        ),
      ).toBe("allowed");
    expect(get).not.toHaveBeenCalled();
  });

  it("AC-F015-3 sends a signed-out visitor to sign in with the page they asked for", async () => {
    const location = { pathname: "/companies", href: "/companies?fit=high" };
    expect(
      await outcome(
        guardRoute({ deployment: READY, session: sessions(() => Promise.resolve(null)) }, location),
      ),
    ).toMatchObject({
      to: "/sign-in",
      search: { redirect: "/companies?fit=high" },
    });
    expect(
      await outcome(
        guardRoute(
          { deployment: READY, session: sessions(() => Promise.resolve(SESSION)) },
          location,
        ),
      ),
    ).toBe("allowed");
  });

  it("AC-F015-3 public pages need no session", async () => {
    const get = vi.fn(() => Promise.resolve(null));
    for (const pathname of ["/sign-in", "/setup", "/401", "/dev/gallery"])
      expect(
        await outcome(
          guardRoute({ deployment: READY, session: sessions(get) }, { pathname, href: pathname }),
        ),
      ).toBe("allowed");
    expect(get).not.toHaveBeenCalled();
    expect(isPublicPath("/inbox")).toBe(false);
    expect(isOpenBeforeSetup("/sign-in")).toBe(false);
  });

  it("AC-F009-1 an API that waits for setup sends people to setup; other failures surface", async () => {
    const waiting = sessions(() => Promise.reject(error(503, "setup.required")));
    const location = { pathname: "/inbox", href: "/inbox" };
    expect(
      await outcome(guardRoute({ deployment: READY, session: waiting }, location)),
    ).toMatchObject({ to: "/setup" });
    const broken = error(500, "internal.unexpected");
    expect(
      await outcome(
        guardRoute(
          { deployment: READY, session: sessions(() => Promise.reject(broken)) },
          location,
        ),
      ),
    ).toBe(broken);
  });
});

describe("the session", () => {
  it("AC-F011-2 reads the session once per page load, and a 401 means signed out", async () => {
    const answers = [json(200, { session: SESSION })];
    const fetch = vi.fn(() => Promise.resolve(answers.shift() ?? apiError(401, "auth.signed_out")));
    const store = createSessionStore(createApiClient({ baseUrl: "https://api.test", fetch }));
    expect(await store.get()).toEqual(SESSION);
    expect(await store.get()).toEqual(SESSION);
    expect(fetch).toHaveBeenCalledOnce();
    store.set(null);
    expect(await store.get()).toBeNull();
    const signedOut = createSessionStore(createApiClient({ baseUrl: "https://api.test", fetch }));
    expect(await signedOut.get()).toBeNull();
  });

  it("other failures are not taken for signed out, and the next read asks again", async () => {
    const fetch = vi.fn(() => Promise.resolve(apiError(503, "setup.required")));
    const store = createSessionStore(createApiClient({ baseUrl: "https://api.test", fetch }));
    await expect(store.get()).rejects.toMatchObject({ code: "setup.required" });
    await expect(store.get()).rejects.toMatchObject({ code: "setup.required" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("the page to return to after sign-in", () => {
  it("AC-F015-3 keeps only paths on this app", () => {
    expect(safePath("/settings?tab=1")).toBe("/settings?tab=1");
    for (const unsafe of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "settings",
      null,
      undefined,
    ])
      expect(safePath(unsafe), String(unsafe)).toBeNull();
    pendingRedirect.save("https://evil.example");
    expect(pendingRedirect.peek()).toBe("/");
    pendingRedirect.save("/companies");
    expect(pendingRedirect.peek()).toBe("/companies");
    pendingRedirect.clear();
    expect(pendingRedirect.peek()).toBe("/");
  });
});

describe("where the deployment stands", () => {
  it("AC-F009-1 only BuildBase's missing ids, or setup.required, mean setup is pending", () => {
    expect(
      waitsForSetup(
        error(503, "config.not_configured", {
          missing: ["BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
        }),
      ),
    ).toBe(true);
    expect(waitsForSetup(error(503, "setup.required"))).toBe(true);
    expect(
      waitsForSetup(
        error(503, "config.not_configured", { missing: ["API_BASE_URL", "BUILDBASE_ORG_ID"] }),
      ),
    ).toBe(false);
    expect(waitsForSetup(error(503, "config.not_configured"))).toBe(false);
    expect(waitsForSetup(error(0, "client.network_failed"))).toBe(false);
  });
});

describe("BuildBase's screens in the design system's colours", () => {
  it("converts token colours to the SDK's HSL triplets", () => {
    expect(hexToHslTriplet("#2350c8")).toBe("224 70% 46%");
    expect(hexToHslTriplet("#ffffff")).toBe("0 0% 100%");
    expect(hexToHslTriplet("#18212b")).toBe("212 28% 13%");
    expect(hexToHslTriplet("#7fd1a8")).toBe("150 47% 66%");
    expect(hexToHslTriplet("#b42318")).toBe("4 76% 40%");
    expect(hexToHslTriplet("rgba(0, 0, 0, 0.5)")).toBeNull();
  });

  it("writes both themes once, the dark one keyed on data-theme", () => {
    const css = buildBaseThemeCss();
    expect(css).toContain(".saas-os-ui { --background: 0 0% 100%;");
    expect(css).toContain('[data-theme="dark"] .saas-os-ui');
    expect(css).toContain("--primary: 224 70% 46%;");
    installBuildBaseTheme();
    installBuildBaseTheme();
    expect(document.querySelectorAll("#ce-buildbase-theme")).toHaveLength(1);
  });
});

describe("words", () => {
  it("CL-UI-07 fills placeholders and leaves unknown ones visible", () => {
    expect(sw("settings.openNamed", { name: "Client X" })).toBe("Open Client X");
    expect(sw("settings.openNamed")).toBe("Open {name}");
    expect(initialsOf("Fran Founder")).toBe("FF");
    expect(initialsOf("founder@example.com")).toBe("FE");
    expect(initialsOf("")).toBe("?");
  });
});
