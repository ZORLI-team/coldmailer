import { afterEach, describe, expect, it, vi } from "vitest";
import { readCollection } from "./content.ts";
import { setupFakeBuildBase } from "./fixtures/fake-buildbase.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("T-004 spike: the SDK's server client on the API Worker", () => {
  it("reads a Collection with the org API token inside workerd", async () => {
    const { fake, env } = setupFakeBuildBase();
    fake.setCollection("persona-templates", [{ title: "Founder-led SaaS" }, { title: "Agency" }]);

    expect(await readCollection(env, "persona-templates")).toEqual([
      { title: "Founder-led SaaS" },
      { title: "Agency" },
    ]);
  });

  it("surfaces BuildBase's 401 for a wrong org API token", async () => {
    const { env } = setupFakeBuildBase();
    await expect(
      readCollection({ ...env, BUILDBASE_API_TOKEN: `${env.BUILDBASE_ORG_ID}:wrong` }, "x"),
    ).rejects.toMatchObject({ status: 401 });
  });
});
