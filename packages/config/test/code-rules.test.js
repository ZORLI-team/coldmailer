// @ts-check
import { describe, expect, it } from "vitest";
import plugin from "../eslint/plugin.js";
import { badNames } from "../eslint/rules/filename-case.js";
import { looksLikeCode } from "../eslint/rules/no-commented-code.js";
import { at, ruleTester } from "./helpers.js";

/**
 * @param {string} name
 * @returns {import("eslint").Rule.RuleModule}
 */
function ruleNamed(name) {
  const rule = plugin.rules?.[name];
  if (!rule || typeof rule === "function") throw new Error(`no rule ${name}`);
  return rule;
}

const tester = ruleTester();

describe("CL-CODE-07 filename-case", () => {
  it("accepts kebab-case and route marks, rejects the rest", () => {
    expect(badNames("apps/api/src/objects/mailbox-coordinator/index.ts")).toEqual([]);
    expect(badNames("apps/api/vitest.workers.config.ts")).toEqual([]);
    expect(badNames("apps/app/src/routes/__root.tsx")).toEqual([]);
    expect(badNames("apps/app/src/routes/inbox/$threadId.tsx")).toEqual([]);
    expect(badNames("apps/app/src/routes/(settings)/_layout/-components/nav.tsx")).toEqual([]);
    expect(badNames("packages/core/src/MailboxCoordinator.ts")).toEqual(["MailboxCoordinator.ts"]);
    expect(badNames("packages/core/src/send_queue/index.ts")).toEqual(["send_queue"]);
    expect(badNames("apps/api/src/$id.ts")).toEqual(["$id.ts"]);
  });

  tester.run("filename-case", ruleNamed("filename-case"), {
    valid: [{ code: "export {};", filename: at("packages/core/src/ids/new-id.ts") }],
    invalid: [
      {
        code: "export {};",
        filename: at("packages/core/src/ids/newId.ts"),
        errors: [{ messageId: "badName" }],
      },
    ],
  });
});

describe("CL-CODE-08 todo-task-id", () => {
  tester.run("todo-task-id", ruleNamed("todo-task-id"), {
    valid: [
      "// TODO(T-031): parse attachments",
      "/* FIXME T-040 */",
      "// Todo lists are a feature, not a marker",
    ],
    invalid: [
      { code: "// TODO: parse attachments", errors: [{ messageId: "missingTask" }] },
      { code: "/* FIXME later */", errors: [{ messageId: "missingTask" }] },
    ],
  });
});

describe("CL-CODE-02 disable-needs-decision", () => {
  tester.run("disable-needs-decision", ruleNamed("disable-needs-decision"), {
    valid: [
      "// eslint-disable-next-line no-console -- D-020",
      "/* eslint-disable max-lines -- allowed by D-018 */",
    ],
    invalid: [
      {
        code: "// eslint-disable-next-line no-console",
        errors: [{ messageId: "missingDecision" }],
      },
      { code: "/* eslint-disable */", errors: [{ messageId: "missingDecision" }] },
      {
        code: "const a = 1; // eslint-disable-line no-unused-vars -- quick fix",
        errors: [{ messageId: "missingDecision" }],
      },
    ],
  });
});

describe("CL-TEST-05 no-skipped-tests", () => {
  tester.run("no-skipped-tests", ruleNamed("no-skipped-tests"), {
    valid: [
      'it("sends", () => {});',
      'describe.each([1])("case %s", () => {});',
      "/x/.test(text);",
      "test.concurrent('a', () => {});",
    ],
    invalid: [
      { code: 'it.skip("sends", () => {});', errors: [{ messageId: "skipped" }] },
      { code: 'describe.only("inbox", () => {});', errors: [{ messageId: "skipped" }] },
      { code: 'test.todo("later");', errors: [{ messageId: "skipped" }] },
      { code: 'it.fails("is wrong", () => {});', errors: [{ messageId: "skipped" }] },
      { code: 'it.skipIf(ci)("flaky", () => {});', errors: [{ messageId: "skipped" }] },
      { code: 'test.concurrent.skip("a", () => {});', errors: [{ messageId: "skipped" }] },
      { code: 'xit("sends", () => {});', errors: [{ messageId: "skipped" }] },
    ],
  });
});

describe("CL-CODE-08 no-commented-code", () => {
  it("tells code from prose", () => {
    for (const code of [
      "const x = 1;",
      "sendEmail(draft)",
      'import { a } from "b"',
      "}",
      "if (ready) {",
      "return build(x)",
    ]) {
      expect(looksLikeCode(code), code).toBe(true);
    }
    for (const prose of [
      "Returns the next send slot for this mailbox.",
      "See newId(prefix) in @ce/core for the format",
      "Retries follow RETRY_DELAYS_SECONDS (docs/ARCHITECTURE.md)",
      "Return early when the mailbox is paused",
    ]) {
      expect(looksLikeCode(prose), prose).toBe(false);
    }
  });

  tester.run("no-commented-code", ruleNamed("no-commented-code"), {
    valid: [
      "// Picks the next mailbox with spare capacity.",
      '/**\n * @example\n * const id = newId("thr");\n */',
      "// eslint-disable-next-line no-console -- D-020",
      "// @ts-expect-error -- the SDK types omit this field",
    ],
    invalid: [
      { code: "// const legacy = loadLegacy();", errors: [{ messageId: "commentedCode" }] },
      { code: "/* if (paused) {\n  return;\n} */", errors: [{ messageId: "commentedCode" }] },
    ],
  });
});
