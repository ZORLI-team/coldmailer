import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CORE_ERRORS } from "../errors/index.ts";
import { describeIssues, parseWith, parseWithAsync } from "./index.ts";

const body = z.object({ to: z.email(), subject: z.string().min(1), tags: z.array(z.string()) });

describe("parseWith", () => {
  it("returns the parsed value", () => {
    const input = { to: "a@b.co", subject: "Hi", tags: [] };
    expect(parseWith(body, input)).toEqual(input);
  });

  it("throws a permanent validation.invalid_input naming paths, never values", () => {
    const run = () =>
      parseWith(body, { to: "jane.doe@acme", subject: "", tags: [3] }, { source: "request body" });
    expect(run).toThrow(
      expect.objectContaining({
        code: "validation.invalid_input",
        kind: "permanent",
        status: 400,
        details: {
          source: "request body",
          issues: ["to: invalid_format", "subject: too_small", "tags.0: invalid_type"],
        },
      }),
    );
  });

  it("throws the code it is given, such as a poison message for queues", () => {
    expect(() => parseWith(body, "x", { error: CORE_ERRORS.malformedMessage })).toThrow(
      expect.objectContaining({
        code: "event.malformed_message",
        kind: "poison",
        details: { source: null, issues: ["(root): invalid_type"] },
      }),
    );
  });

  it("parses asynchronously too", async () => {
    const schema = z.string().refine(async (value) => Promise.resolve(value === "ok"));
    await expect(parseWithAsync(schema, "ok")).resolves.toBe("ok");
    await expect(parseWithAsync(schema, "no")).rejects.toMatchObject({
      code: "validation.invalid_input",
      details: { issues: ["(root): custom"] },
    });
  });

  it("describeIssues lists each issue path", () => {
    const result = body.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(describeIssues(result.error)).toHaveLength(3);
  });
});
