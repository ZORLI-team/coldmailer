// @ts-check
import { describe, expect, it } from "vitest";
import plugin from "../eslint/plugin.js";
import { soundsLikePolicy } from "../eslint/rules/no-magic-policy.js";
import { at, ruleTester } from "./helpers.js";

const rule = plugin.rules?.["no-magic-policy"];
if (!rule || typeof rule === "function") throw new Error("no rule no-magic-policy");

const file = at("apps/api/src/features/send/pacing.ts");
const tester = ruleTester();

describe("CL-CODE-03 no-magic-policy", () => {
  it("recognises policy-like names", () => {
    expect(soundsLikePolicy("dailyCap")).toBe(true);
    expect(soundsLikePolicy("expirationTtl")).toBe(true);
    expect(soundsLikePolicy("MAX_RETRIES")).toBe(true);
    expect(soundsLikePolicy("delaySeconds")).toBe(true);
    expect(soundsLikePolicy("MS_PER_SECOND")).toBe(false);
    expect(soundsLikePolicy("status")).toBe(false);
    expect(soundsLikePolicy("items")).toBe(false);
  });

  tester.run("no-magic-policy", rule, {
    valid: [
      {
        code: 'import { DAILY_CAP_WARMED } from "@ce/core/constants"; const cap = DAILY_CAP_WARMED;',
        filename: file,
      },
      { code: "const limit = 1; const retries = 0;", filename: file },
      { code: "const MS_PER_SECOND = 1000;", filename: file },
      { code: "const response = { status: 404 };", filename: file },
      { code: "const settings = { DAILY_CAP_WARMED };", filename: file },
      { code: "setTimeout(run, delay);", filename: file },
      { code: 'await step.sleep("wait", spacing);', filename: file },
    ],
    invalid: [
      {
        code: "const DAILY_CAP_WARMED = 30;",
        filename: file,
        errors: [{ messageId: "redefined" }],
      },
      {
        code: 'const SEND_WINDOW_DAYS = ["mon"];',
        filename: file,
        errors: [{ messageId: "redefined" }],
      },
      { code: "const dailyCap = 30;", filename: file, errors: [{ messageId: "literal" }] },
      {
        code: "kv.put(key, value, { expirationTtl: 600 });",
        filename: file,
        errors: [{ messageId: "literal" }],
      },
      { code: "const ttlSeconds = 60 * 60;", filename: file, errors: [{ messageId: "literal" }] },
      {
        code: "class Pacer { maxRetries = 3; }",
        filename: file,
        errors: [{ messageId: "literal" }],
      },
      {
        code: "function page(size = 50) { return size; }",
        filename: file,
        errors: [{ messageId: "literal" }],
      },
      { code: "config.timeout = 3000;", filename: file, errors: [{ messageId: "literal" }] },
      { code: "setTimeout(run, 5000);", filename: file, errors: [{ messageId: "duration" }] },
      {
        code: 'await step.sleep("wait", "4 minutes");',
        filename: file,
        errors: [{ messageId: "duration" }],
      },
    ],
  });
});
