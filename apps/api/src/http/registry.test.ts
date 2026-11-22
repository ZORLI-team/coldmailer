// T-008: the route registry refuses routes without a permission (AC-F007-1)
// and guards every non-public route (CL-SEC-01).
import { createRoute, z } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { afterEach, describe, expect, it } from "vitest";
import app from "../index.ts";
import { CONFIGURED, errorOf, get, testApp } from "./fixtures/http.ts";
import {
  defineRoute,
  isPermission,
  newApi,
  PUBLIC,
  refuseUnauthenticated,
  register,
  setPermissionGuard,
  type ApiRoute,
  type Permission,
} from "./registry.ts";

afterEach(() => {
  setPermissionGuard(refuseUnauthenticated);
});

const echoBody = z.object({ name: z.string().min(1) });

function echoRoute(permission: Permission, path = "/echo"): ApiRoute {
  return defineRoute({
    permission,
    route: createRoute({
      method: "post",
      path,
      request: { body: { content: { "application/json": { schema: echoBody } } } },
      responses: {
        200: {
          description: "Echo",
          content: { "application/json": { schema: echoBody } },
        },
      },
    }),
    handler: (c) => c.json(c.req.valid("json"), 200),
  });
}

function withPermission(permission: unknown): ApiRoute {
  return { ...echoRoute(PUBLIC), permission };
}

function codeOf(run: () => void): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
  return undefined;
}

function post(target: ReturnType<typeof testApp>["app"], path: string, body: unknown) {
  return target.request(
    `https://api.example.com${path}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    CONFIGURED,
  );
}

describe("the route registry", () => {
  it("runs inside workerd, not Node", () => {
    expect(navigator.userAgent).toBe("Cloudflare-Workers");
  });

  it("AC-F007-1 refuses to register a route that declares no permission", () => {
    for (const missing of [undefined, null, ""])
      expect(
        codeOf(() => {
          register(newApi(), "/v1/test", [withPermission(missing)]);
        }),
      ).toBe("http.route_without_permission");
  });

  it("AC-F007-1 refuses a permission that is neither public nor a permission key", () => {
    for (const bad of ["Public", "admin", "mailboxes.", ".connect", "Mailboxes.Connect", 7])
      expect(isPermission(bad), String(bad)).toBe(false);
    expect(
      codeOf(() => {
        register(newApi(), "/v1/test", [withPermission("admin")]);
      }),
    ).toBe("http.route_without_permission");
    expect(isPermission("public")).toBe(true);
    expect(isPermission("mailboxes.connect")).toBe(true);
  });

  it("AC-F007-1 the whole app fails to build when a feature adds a route without a permission", () => {
    const code = codeOf(() =>
      testApp({
        extend: (api) => {
          register(api, "/v1/broken", [withPermission(undefined)]);
        },
      }),
    );
    expect(code).toBe("http.route_without_permission");
  });

  it("refuses the same method and path registered twice", () => {
    const api = newApi();
    register(api, "/v1/a", [echoRoute(PUBLIC)]);
    expect(
      codeOf(() => {
        register(api, "/v1/a/", [echoRoute(PUBLIC)]);
      }),
    ).toBe("http.duplicate_route");
  });

  it("AC-F007-1 every route the Worker serves declares its permission in the OpenAPI document", async () => {
    const response = await get(app, "/openapi.json");
    const document = await response.json<{ paths: Record<string, Record<string, unknown>> }>();
    const operations = Object.values(document.paths).flatMap((item) => Object.values(item));
    expect(operations.length).toBeGreaterThanOrEqual(3);
    for (const operation of operations)
      expect(isPermission((operation as Record<string, unknown>)["x-permission"])).toBe(true);
  });

  it("CL-SEC-01 a protected route is refused until a permission guard lets the caller in", async () => {
    const { app: api } = testApp({
      extend: (target) => {
        register(target, "/v1/test", [echoRoute("mailboxes.connect")]);
      },
    });
    const refused = await post(api, "/v1/test/echo", { name: "a" });
    expect(refused.status).toBe(401);
    expect((await errorOf(refused)).code).toBe("auth.signed_out");

    const asked: Permission[] = [];
    setPermissionGuard((_c, permission) => {
      asked.push(permission);
      return Promise.resolve();
    });
    const allowed = await post(api, "/v1/test/echo", { name: "a" });
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ name: "a" });
    expect(asked).toEqual(["mailboxes.connect"]);
  });

  it("a public route never runs the permission guard", async () => {
    let calls = 0;
    setPermissionGuard(() => {
      calls += 1;
      return Promise.reject(new Error("must not run"));
    });
    const { app: api } = testApp({
      extend: (target) => {
        register(target, "/v1/test", [echoRoute(PUBLIC)]);
      },
    });
    expect((await post(api, "/v1/test/echo", { name: "a" })).status).toBe(200);
    expect(calls).toBe(0);
  });

  it("CL-CODE-04 a body that fails its schema answers 400 naming paths, not values", async () => {
    const { app: api } = testApp({
      extend: (target) => {
        register(target, "/v1/test", [echoRoute(PUBLIC)]);
      },
    });
    const response = await post(api, "/v1/test/echo", { name: "", other: "jane.doe@acme.com" });
    expect(response.status).toBe(400);
    const error = await errorOf(response);
    expect(error.code).toBe("validation.invalid_input");
    expect(error.details).toEqual({ source: "json", issues: ["name: too_small"] });
    expect(JSON.stringify(error)).not.toContain("jane.doe");
  });
});
