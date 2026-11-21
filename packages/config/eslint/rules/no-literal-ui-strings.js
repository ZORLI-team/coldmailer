// @ts-check
/**
 * Every user-visible string in the app lives in apps/app/src/messages/en.json
 * (CL-UI-07): no words as JSX text, as string children, or in the attributes
 * a person reads or hears.
 */

/** @typedef {import("estree").Node} EstreeNode */

const READABLE_ATTRIBUTES = new Set([
  "alt",
  "title",
  "label",
  "placeholder",
  "description",
  "heading",
  "caption",
  "tooltip",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
]);
const HAS_WORD = /\p{L}/u;

/**
 * @param {unknown} node
 * @returns {string | null} Static text of a string literal or plain template.
 */
function staticText(node) {
  const value =
    /** @type {{ type?: string, value?: unknown, quasis?: { value: { cooked?: string | null } }[], expressions?: unknown[] } | null} */ (
      node
    );
  if (value?.type === "Literal" && typeof value.value === "string") return value.value;
  if (value?.type === "TemplateLiteral" && value.expressions?.length === 0)
    return value.quasis?.[0]?.value.cooked ?? null;
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Disallow literal user-visible strings in JSX" },
    schema: [],
    messages: { literal: "Move this text to apps/app/src/messages/en.json (CL-UI-07)." },
  },
  create(context) {
    /**
     * @param {EstreeNode} node
     * @param {string | null} text
     */
    function check(node, text) {
      if (text !== null && HAS_WORD.test(text)) context.report({ node, messageId: "literal" });
    }

    return {
      /** @param {EstreeNode & { value?: string }} node */
      JSXText(node) {
        check(node, node.value ?? null);
      },
      /** @param {EstreeNode & { expression?: unknown, parent?: { type: string } }} node */
      JSXExpressionContainer(node) {
        const parentType = node.parent?.type;
        if (parentType === "JSXElement" || parentType === "JSXFragment")
          check(node, staticText(node.expression));
      },
      /** @param {EstreeNode & { name?: { name?: unknown }, value?: unknown }} node */
      JSXAttribute(node) {
        const name = node.name?.name;
        if (typeof name !== "string" || !READABLE_ATTRIBUTES.has(name)) return;
        const value = /** @type {{ type?: string, expression?: unknown } | null | undefined} */ (
          node.value
        );
        check(
          node,
          staticText(value?.type === "JSXExpressionContainer" ? value.expression : value),
        );
      },
    };
  },
};

export default rule;
