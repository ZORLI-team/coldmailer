// T-046: what the template library makes of the records BuildBase keeps
// (AC-F035-1): checked with the personas' and sequences' own schemas, empty
// parts filled in, content as an object or JSON text, at most
// TEMPLATE_LIBRARY_ITEMS_MAX of a kind. A stub stands in for the facade.
import {
  FIT_THRESHOLD_DEFAULT,
  RESEARCH_MAX_PAGES,
  TEMPLATE_LIBRARY_ITEMS_MAX,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { FOLLOW_UP_SLOTS } from "@ce/core/tasks";
import { slotKey, slotsOf } from "@ce/core/templates";
import { describe, expect, it } from "vitest";
import type { CollectionItem, CollectionsReader } from "../../platform/buildbase/index.ts";
import { DEFAULT_FIRST_EMAIL } from "../angles/template.ts";
import { PERSONA_TEMPLATE, SEQUENCE_TEMPLATE } from "./fixtures/library.ts";
import { templateLibrary } from "./library.ts";
import { TEMPLATE_COLLECTIONS } from "./model.ts";

function stub(collections: Record<string, readonly CollectionItem[]>): CollectionsReader {
  return { records: (slug) => Promise.resolve(collections[slug] ?? []) };
}

const records = (...data: Record<string, unknown>[]) =>
  data.map((fields, index) => ({ id: `r${String(index + 1)}`, data: fields }));

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return { code: error.code, details: error.details };
    throw error;
  }
  throw new Error("expected a failure");
}

describe("templateLibrary", () => {
  it("AC-F035-1 reads persona content as an object or as JSON text, with the parts it leaves out empty", async () => {
    const library = templateLibrary(
      stub({
        [TEMPLATE_COLLECTIONS.persona]: records(PERSONA_TEMPLATE, {
          name: "  Bare  ",
          description: "",
          content: JSON.stringify({}),
        }),
      }),
    );
    const { items, skipped } = await library.personas();
    expect(skipped).toBe(0);
    expect(items[0]?.persona.pains).toEqual({
      values: ["Chasing late invoices by hand"],
      why: null,
    });
    expect(items[1]).toEqual({
      id: "r2",
      kind: "persona",
      name: "Bare",
      description: null,
      industry: null,
      goal: null,
      persona: {
        titles: { values: [], why: null },
        seniority: { values: [], why: null },
        companies: {
          industries: [],
          employeesMin: null,
          employeesMax: null,
          locations: [],
          why: null,
        },
        signals: { values: [], why: null },
        keywords: { values: [], why: null },
        negatives: { values: [], why: null },
        pains: { values: [], why: null },
        disqualifiers: { values: [], why: null },
        research: {
          pages: [],
          maxPages: RESEARCH_MAX_PAGES,
          fitThreshold: FIT_THRESHOLD_DEFAULT,
          why: null,
        },
      },
    });
  });

  it("AC-F035-1 checks each template as the personas and sequences APIs check what a person saves", async () => {
    const library = templateLibrary(
      stub({
        [TEMPLATE_COLLECTIONS.persona]: records(
          { name: "No content" },
          { name: "Bad JSON", content: "{not json" },
          { name: "Too many pages", content: { research: { pages: [], maxPages: 99 } } },
          { content: {} },
        ),
        [TEMPLATE_COLLECTIONS.sequence]: records(
          SEQUENCE_TEMPLATE,
          { name: "No subject", content: { steps: [{ delayDays: 0, body: "Hi" }] } },
          {
            name: "Bad slot",
            content: { steps: [{ delayDays: 0, subject: "Hi", body: "{{a b}}" }] },
          },
          { name: "No steps", content: { steps: [] } },
        ),
      }),
    );
    expect(await library.personas()).toEqual({ items: [], industries: [], skipped: 4 });
    const sequences = await library.sequences();
    expect(sequences.items.map((item) => item.name)).toEqual([SEQUENCE_TEMPLATE.name]);
    expect(sequences.skipped).toBe(3);
    expect(await failure(library.sequence("r2"))).toEqual({
      code: "template_library.template_invalid",
      details: { kind: "sequence", id: "r2", fields: ["content.steps.0.subject"] },
    });
    expect(await failure(library.persona("r4"))).toMatchObject({
      details: { fields: ["name"] },
    });
    expect((await library.sequence("r1")).steps).toHaveLength(3);
  });

  it("AC-F035-1 offers at most TEMPLATE_LIBRARY_ITEMS_MAX templates of a kind, in BuildBase's order", async () => {
    const many = Array.from({ length: TEMPLATE_LIBRARY_ITEMS_MAX + 2 }, (_, index) => ({
      ...PERSONA_TEMPLATE,
      name: `Template ${String(index + 1)}`,
    }));
    const library = templateLibrary(stub({ [TEMPLATE_COLLECTIONS.persona]: records(...many) }));
    const { items } = await library.personas();
    expect(items).toHaveLength(TEMPLATE_LIBRARY_ITEMS_MAX);
    expect(items[0]?.name).toBe("Template 1");
    const beyond = `r${String(TEMPLATE_LIBRARY_ITEMS_MAX + 1)}`;
    expect((await failure(library.persona(beyond))).code).toBe("template_library.not_found");
  });

  it("CR-163 the starter templates pass their check, and step aside once BuildBase has one of the kind", async () => {
    const empty = templateLibrary(stub({}));
    const [starters, sequences] = [await empty.personas(), await empty.sequences()];
    expect([starters.skipped, sequences.skipped]).toEqual([0, 0]);
    expect(starters.items.length).toBeGreaterThan(0);
    // What the writer fills: the first email's slots, and the follow-ups a sequence asks for (CR-197).
    const slots = new Set([
      ...slotsOf(DEFAULT_FIRST_EMAIL.subject, DEFAULT_FIRST_EMAIL.body).map(slotKey),
      ...FOLLOW_UP_SLOTS.map((name) => slotKey({ kind: "ai", name })),
    ]);
    for (const { steps, name } of sequences.items) {
      // The email a person reviews is the one the sequence sends.
      expect(steps[0], name).toMatchObject(DEFAULT_FIRST_EMAIL);
      for (const slot of slotsOf(...steps.map((step) => step.body)))
        expect(slots.has(slotKey(slot)) || slot.name === "company", `${name}: ${slot.name}`).toBe(
          true,
        );
    }
    const own = templateLibrary(
      stub({ [TEMPLATE_COLLECTIONS.sequence]: records(SEQUENCE_TEMPLATE) }),
    );
    expect((await own.sequences()).items.map((item) => item.id)).toEqual(["r1"]);
    expect((await own.personas()).items).toEqual(starters.items);
    await expect(own.sequence("starter-one-email")).rejects.toMatchObject({
      code: "template_library.not_found",
    });
  });
});
