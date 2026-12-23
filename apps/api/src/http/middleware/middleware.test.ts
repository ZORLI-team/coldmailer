// T-008: correlation ids at the HTTP entry point (AC-F006-1) and JSON errors.
import { createRoute, z } from "@hono/zod-openapi";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { isId, newId } from "@ce/core/ids";
import { REQUEST_BODY_MAX_BYTES } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { API_ORIGIN, CONFIGURED, errorOf, get, testApp } from "../fixtures/http.ts";
import { defineRoute, PUBLIC, register } from "../registry.ts";
import { CORRELATION_HEADER } from "./correlation.ts";

const failing = (thrown: () => never) =>
  defineRoute({
    permission: PUBLIC,
    route: createRoute({
      method: "get",
      path: "/fail",
      responses: { 200: { description: "never" } },
    }),
    handler: (c) => {
      c.get("logger").info("about to fail");
      return thrown();
    },
  });

function appThatThrows(thrown: () => never) {
  return testApp({
    extend: (api) => {
      register(api, "/v1/test", [failing(thrown)]);
    },
  });
}

const bodyRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/body",
    request: {
      body: { content: { "application/json": { schema: z.object({ a: z.string() }) } } },
    },
    responses: { 200: { description: "ok" } },
  }),
  handler: (c) => c.body(null, 200),
});

describe("correlation ids", () => {
  it("AC-F006-1 a request without a correlation id gets a new cor_ id, echoed on the response", async () => {
    const { app } = testApp();
    const first = (await get(app, "/health")).headers.get(CORRELATION_HEADER);
    const second = (await get(app, "/health")).headers.get(CORRELATION_HEADER);
    expect(isId(first, "cor")).toBe(true);
    expect(isId(second, "cor")).toBe(true);
    expect(second).not.toBe(first);
  });

  it("AC-F006-1 a valid incoming correlation id is kept, not replaced", async () => {
    const { app } = testApp();
    const incoming = newId("cor");
    const response = await get(app, "/health", { [CORRELATION_HEADER]: incoming });
    expect(response.headers.get(CORRELATION_HEADER)).toBe(incoming);
  });

  it("AC-F006-1 an incoming value that is not a cor_ id is replaced with a new one", async () => {
    const { app } = testApp();
    for (const bad of ["abc", newId("ws"), "cor_<script>"]) {
      const response = await get(app, "/health", { [CORRELATION_HEADER]: bad });
      const id = response.headers.get(CORRELATION_HEADER);
      expect(id).not.toBe(bad);
      expect(isId(id, "cor")).toBe(true);
    }
  });

  it("AC-F006-1 log lines and error answers carry the request's correlation id", async () => {
    const { app, logs } = appThatThrows(() => {
      throw new Error("database exploded for jane.doe@acme.com");
    });
    const incoming = newId("cor");
    const response = await get(app, "/v1/test/fail", { [CORRELATION_HEADER]: incoming });
    expect((await errorOf(response)).correlationId).toBe(incoming);
    expect(response.headers.get(CORRELATION_HEADER)).toBe(incoming);
    expect(logs.length).toBe(2);
    for (const { line } of logs) expect(line["correlationId"]).toBe(incoming);
  });
});

describe("error answers", () => {
  it("CL-CODE-05 an AppError answers with its status, code, kind and masked details", async () => {
    const { app, logs } = appThatThrows(() => {
      throw new AppError(CORE_ERRORS.conflict, { details: { owner: "jane.doe@acme.com" } });
    });
    const response = await get(app, "/v1/test/fail");
    expect(response.status).toBe(409);
    const error = await errorOf(response);
    expect(error).toMatchObject({
      code: "resource.conflict",
      kind: "permanent",
      message: "This changed since you loaded it.",
      details: { owner: "j***@acme.com" },
    });
    expect(logs.filter((log) => log.level === "error")).toEqual([]);
    // CR-165: the log says why, with the same masked details.
    expect(logs).toContainEqual({
      level: "info",
      line: expect.objectContaining({
        msg: "request refused",
        code: "resource.conflict",
        status: 409,
        details: { owner: "j***@acme.com" },
      }) as Record<string, unknown>,
    });
  });

  it("CR-165 a visitor who is not signed in is not logged as refused", async () => {
    const { app, logs } = appThatThrows(() => {
      throw new AppError(CORE_ERRORS.signedOut);
    });
    expect((await get(app, "/v1/test/fail")).status).toBe(401);
    expect(logs.filter(({ line }) => line["msg"] === "request refused")).toEqual([]);
  });

  it("CL-CODE-05 any other thrown value is a 500 internal.unexpected that leaks nothing and is logged", async () => {
    const { app, logs } = appThatThrows(() => {
      throw new Error("database exploded for jane.doe@acme.com with Bearer abc.def");
    });
    const response = await get(app, "/v1/test/fail");
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("exploded");
    expect(JSON.parse(text)).toMatchObject({
      error: { code: "internal.unexpected", kind: "retryable", details: {} },
    });
    const errors = logs.filter((log) => log.level === "error");
    expect(errors).toHaveLength(1);
    expect(errors[0]?.line).toMatchObject({ msg: "request failed", code: "internal.unexpected" });
    expect(JSON.stringify(logs)).not.toContain("jane.doe");
  });

  it("an unknown path answers 404 resource.not_found as JSON", async () => {
    const { app } = testApp();
    const response = await get(app, "/v1/nothing-here");
    expect(response.status).toBe(404);
    expect((await errorOf(response)).code).toBe("resource.not_found");
  });

  it("CL-CODE-04 a body that is not JSON answers 400 validation.invalid_input", async () => {
    const { app } = testApp({
      extend: (api) => {
        register(api, "/v1/test", [bodyRoute]);
      },
    });
    const response = await app.request(
      `${API_ORIGIN}/v1/test/body`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not json",
      },
      CONFIGURED,
    );
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe("validation.invalid_input");
  });
});

describe("the request body limit", () => {
  it("CR-139 a body over REQUEST_BODY_MAX_BYTES is refused as request.too_large before the route reads it", async () => {
    const { app } = testApp({
      extend: (api) => {
        register(api, "/v1/test", [bodyRoute]);
      },
    });
    const post = (body: string) =>
      app.request(
        `${API_ORIGIN}/v1/test/body`,
        { method: "POST", headers: { "content-type": "application/json" }, body },
        CONFIGURED,
      );
    const tooLarge = await post(JSON.stringify({ a: "x".repeat(REQUEST_BODY_MAX_BYTES) }));
    expect(tooLarge.status).toBe(413);
    expect((await errorOf(tooLarge)).code).toBe("request.too_large");
    expect((await post(JSON.stringify({ a: "fits" }))).status).toBe(200);
  });
});
