// @ts-check
/** No skipped, focused, pending or inverted tests (CL-TEST-05). */

/** @typedef {import("estree").Node} EstreeNode */

const RUNNERS = new Set(["it", "test", "describe", "suite", "bench"]);
const MODIFIERS = new Set(["skip", "only", "todo", "fails", "skipIf", "runIf"]);
const SHORTHANDS = new Set(["xit", "xtest", "xdescribe", "fit", "fdescribe"]);

/**
 * @param {EstreeNode} node
 * @returns {string | null}
 */
function rootName(node) {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression") return rootName(node.object);
  if (node.type === "CallExpression") return rootName(node.callee);
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Disallow skipped, focused and inverted tests" },
    schema: [],
    messages: {
      skipped: "Tests are never skipped, focused or inverted: remove {{name}} (CL-TEST-05).",
    },
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (
          node.computed ||
          node.property.type !== "Identifier" ||
          !MODIFIERS.has(node.property.name)
        )
          return;
        const name = rootName(node.object);
        if (name !== null && RUNNERS.has(name))
          context.report({ node, messageId: "skipped", data: { name: `.${node.property.name}` } });
      },
      CallExpression(node) {
        if (node.callee.type === "Identifier" && SHORTHANDS.has(node.callee.name)) {
          context.report({ node, messageId: "skipped", data: { name: node.callee.name } });
        }
      },
    };
  },
};

export default rule;
