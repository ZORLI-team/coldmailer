// T-032: structured answers read as JSON (CL-AI-03).
import { describe, expect, it } from "vitest";
import { readJsonAnswer } from "./json.ts";

describe("readJsonAnswer", () => {
  it("CL-AI-03 reads JSON, or JSON in a code fence; anything else is model.invalid_output", () => {
    expect(readJsonAnswer(' {"intent":"question"} ')).toEqual({ intent: "question" });
    expect(readJsonAnswer('```json\n{"intent":"question"}\n```')).toEqual({ intent: "question" });
    expect(() => readJsonAnswer("It is a question.")).toThrow(
      expect.objectContaining({ code: "model.invalid_output" }),
    );
  });
});
