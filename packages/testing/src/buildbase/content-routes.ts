import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
import type { FakeCore } from "./core.ts";
import { bearer, ok, refuse } from "./core.ts";

/**
 * BuildBase Collections as the server content client reads them, with the
 * org API token: `GET /api/collections` and `GET /api/collections/data/:slug`;
 * and the server subscriber read (`GET /api/v1/server/subscribers/:email`),
 * which setup uses to check the org API token. The fake keeps no subscribers:
 * a valid token gets 404 `SUBSCRIBER_NOT_FOUND`, as the real server answers
 * for an address it does not know.
 */
export function contentRoutes(core: FakeCore): Hono {
  const app = new Hono();

  const requireApiToken: MiddlewareHandler = async (c, next) => {
    if (bearer(c) !== core.config.apiToken) return refuse(c, 401, "Invalid API token");
    await next();
    return undefined;
  };
  app.use("/api/collections", requireApiToken);
  app.use("/api/collections/*", requireApiToken);
  app.use("/api/v1/server/*", requireApiToken);

  app.get("/api/v1/server/subscribers/:email", (c) =>
    refuse(c, 404, "Subscriber not found", { code: "SUBSCRIBER_NOT_FOUND" }),
  );

  app.get("/api/collections", (c) => {
    const docs = [...core.state.collections.entries()].map(([slug, records]) => ({
      _id: records[0]?.collectionId ?? slug,
      slug,
      name: slug,
      archived: false,
    }));
    return c.json({
      docs,
      totalDocs: docs.length,
      limit: docs.length,
      page: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  app.get("/api/collections/data/:slug", (c) => {
    const records = core.state.collections.get(c.req.param("slug"));
    if (!records) return refuse(c, 404, "Collection not found");
    return ok(c, records);
  });

  return app;
}
