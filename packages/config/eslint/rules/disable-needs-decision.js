// @ts-check
/**
 * An eslint-disable comment names the decision that allows it, for example
 * `// eslint-disable-next-line no-console -- D-020` (CL-CODE-02).
 */

const DIRECTIVE = /^\s*eslint-disable(-next-line|-line)?\b/;
const DECISION_ID = /\bD-\d{3}\b/;

/**
 * A location one column before the comment. A blanket `eslint-disable`
 * silences every problem from its own position on, including this rule's;
 * reporting just before it keeps the report visible (the technique used by
 * @eslint-community/eslint-plugin-eslint-comments).
 * @param {import("estree").SourceLocation} loc
 * @returns {import("estree").SourceLocation}
 */
function beforeDirective(loc) {
  return { start: { line: loc.start.line, column: loc.start.column - 1 }, end: loc.end };
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Require a decision id in every eslint-disable comment" },
    schema: [],
    messages: {
      missingDecision:
        "Name the decision in docs/plan/DECISIONS.md that allows this disable (for example -- D-018).",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (DIRECTIVE.test(comment.value) && !DECISION_ID.test(comment.value) && comment.loc) {
            context.report({ loc: beforeDirective(comment.loc), messageId: "missingDecision" });
          }
        }
      },
    };
  },
};

export default rule;
