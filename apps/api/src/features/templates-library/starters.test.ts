// CR-163: a workspace of an organisation whose BuildBase holds no templates
// is offered the starter templates, listed and copied through the same
// routes as any other (F-035).
import { OFFER_GOALS } from "@ce/core/kinds";
import { describe, expect, it } from "vitest";
import { answered, team, useTemplateLibrary } from "./fixtures/library.ts";
import { STARTER_TEMPLATES } from "./starters.ts";

const api = useTemplateLibrary();

interface TemplateList {
  items: { id: string; name: string }[];
  skipped: number;
}

describe("starter templates", () => {
  it("CR-255 every ready-made goal but selling has its own, and authors need no job title", async () => {
    const t = await team(api);
    for (const goal of OFFER_GOALS.filter((each) => each !== "sell")) {
      const path = `/v1/template-library/personas?goal=${goal}`;
      const { items } = await answered<TemplateList>(await t.as(t.member, path), 200);
      expect(items.length, goal).toBeGreaterThan(0);
    }
    const start = "/v1/template-library/personas/starter-article-author/start";
    const author = await answered(await t.post(t.owner, start, {}), 201);
    expect(author).toMatchObject({ untitled: true, titles: { values: [] } });
  });

  it("CR-163 AC-F035-1 a library BuildBase has no collection for offers the starter templates, which copy like any other", async () => {
    const t = await team(api);
    for (const kind of ["persona", "sequence"] as const) {
      const path = `/v1/template-library/${kind}s`;
      const listed = await answered<TemplateList>(await t.as(t.member, path), 200);
      expect(listed.skipped).toBe(0);
      expect(listed.items.map((item) => item.id)).toEqual(
        STARTER_TEMPLATES[kind].map((record) => record.id),
      );
      for (const { id, name } of listed.items) {
        const copy = await answered<{ name: string; version: number }>(
          await t.post(t.owner, `${path}/${id}/start`, {}),
          201,
        );
        expect(copy).toMatchObject({ name, version: 1 });
      }
    }
  });
});
