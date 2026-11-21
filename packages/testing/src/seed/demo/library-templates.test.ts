import { describe, expect, it } from "vitest";
import { createServerClient } from "@buildbase/sdk/server";
import { createFakeBuildBase } from "../../buildbase/index.ts";
import { seedDemo, seedWorkspace } from "../index.ts";
import {
  DEMO_PERSONA_TEMPLATES,
  DEMO_SEQUENCE_TEMPLATES,
  PERSONA_TEMPLATES_COLLECTION,
  SEQUENCE_TEMPLATES_COLLECTION,
} from "./library-templates.ts";

describe("the demo template library", () => {
  it("AC-F035-1 seedDemo stocks the library Collections the server content client reads", async () => {
    const fake = createFakeBuildBase();
    seedDemo(fake);
    const content = createServerClient({
      serverUrl: fake.baseUrl,
      apiToken: fake.config.apiToken,
      fetch: fake.fetch,
      cache: false,
    });
    const personas = await content.collections.data<{ name: string; industry: string }>(
      PERSONA_TEMPLATES_COLLECTION,
    );
    const sequences = await content.collections.data<{ name: string }>(
      SEQUENCE_TEMPLATES_COLLECTION,
    );
    expect(personas.map((record) => record.data.name)).toEqual([
      "Agency finance lead",
      "Founder-led studio",
      "Bookkeeping firm partner",
    ]);
    expect(new Set(personas.map((record) => record.data.industry))).toEqual(
      new Set(["Marketing agencies", "Bookkeeping"]),
    );
    expect(sequences.map((record) => record.data.name)).toEqual([
      "Invoice reminders, three touches",
      "Practice partners, two touches",
    ]);
  });

  it("T-079 stocking the library leaves the demo workspaces' ids as they were", () => {
    const stocked = seedDemo(createFakeBuildBase());
    const plain = createFakeBuildBase();
    const founder = seedWorkspace(plain, {
      name: "Founder workspace",
      owner: { email: "founder@example.com", name: "Fran Founder" },
    });
    expect(stocked[0]?.workspace._id).toBe(founder.workspace._id);
    expect(stocked[0]?.owner._id).toBe(founder.owner._id);
  });

  it("AC-F035-2 every demo sequence opens with a subject and every follow-up replies in its thread", () => {
    for (const template of DEMO_SEQUENCE_TEMPLATES) {
      const raw = template["content"];
      const content = (typeof raw === "string" ? JSON.parse(raw) : raw) as {
        steps: { subject?: string | null; delayDays: number; body: string }[];
      };
      const [first, ...rest] = content.steps;
      expect(first?.subject?.trim()).toBeTruthy();
      for (const step of rest) expect(step.subject ?? null).toBeNull();
    }
    expect(DEMO_PERSONA_TEMPLATES.every((template) => template["content"] !== undefined)).toBe(
      true,
    );
  });
});
