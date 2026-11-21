// T-048: the fake web answers only the sites a test set up, with their
// robots.txt, refusals and outages, and records each request.
import { describe, expect, it } from "vitest";
import { createFakeWeb } from "./index.ts";

describe("the fake web", () => {
  it("answers a site's pages and robots.txt on its domain and www, and records the user agent", async () => {
    const web = createFakeWeb();
    web.site("northwind.example", {
      robots: "User-agent: *\nDisallow: /private",
      pages: {
        "/": "<title>Northwind</title>",
        "/old": { status: 301, location: "/new" },
        "/data.json": { html: "{}", contentType: "application/json" },
      },
    });
    const home = await web.fetch("https://www.northwind.example/", {
      headers: { "User-Agent": "research-test" },
    });
    expect([home.status, await home.text()]).toEqual([200, "<title>Northwind</title>"]);
    expect(await (await web.fetch("https://northwind.example/robots.txt")).text()).toContain(
      "Disallow: /private",
    );
    const moved = await web.fetch("https://northwind.example/old", { redirect: "manual" });
    expect([moved.status, moved.headers.get("Location")]).toEqual([301, "/new"]);
    expect(
      (await web.fetch("https://northwind.example/data.json")).headers.get("Content-Type"),
    ).toBe("application/json");
    expect((await web.fetch("https://northwind.example/missing")).status).toBe(404);
    expect(web.requested[0]).toEqual({
      url: "https://www.northwind.example/",
      method: "GET",
      userAgent: "research-test",
    });
    expect(web.pathsAsked("northwind.example")).toEqual([
      "/",
      "/robots.txt",
      "/old",
      "/data.json",
      "/missing",
    ]);
  });

  it("has no robots.txt by default, refuses blocked sites, fails offline and unknown hosts", async () => {
    const web = createFakeWeb();
    web.site("kiln.example", { pages: { "/": "<p>Kiln</p>" } });
    expect((await web.fetch("https://kiln.example/robots.txt")).status).toBe(404);
    web.block("lumen.example", 429);
    expect((await web.fetch("https://lumen.example/")).status).toBe(429);
    web.offline("kiln.example");
    await expect(web.fetch("https://kiln.example/")).rejects.toThrow(TypeError);
    await expect(web.fetch("https://nowhere.example/")).rejects.toThrow(TypeError);
    web.reset();
    expect(web.requested).toEqual([]);
    await expect(web.fetch("https://lumen.example/")).rejects.toThrow(TypeError);
  });
});
