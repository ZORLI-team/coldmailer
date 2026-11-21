// @ts-check
/**
 * UI code uses design tokens only (CL-UI-01): no hex or functional colours,
 * no Tailwind arbitrary values (`w-[13px]`, `bg-[#fff]`) other than token
 * variables (`bg-[var(--token)]`), and no literal values in a `style` prop.
 */

/** @typedef {import("estree").Node} EstreeNode */

const RAW_VALUE = [
  /(^|[\s:([,'"])#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?=$|[\s;),\]'"])/,
  /\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(/,
  /(^|[\s:])!?-?[a-z][a-z0-9-]*-\[(?!var\(--)[^\]]+\](?!:)/,
];

/**
 * @param {string} text
 * @returns {boolean}
 */
export function hasRawValue(text) {
  return RAW_VALUE.some((pattern) => pattern.test(text));
}

/**
 * @param {EstreeNode} node
 * @returns {boolean}
 */
function isRawStyleValue(node) {
  if (node.type === "Literal")
    return !(typeof node.value === "string" && node.value.startsWith("var(--"));
  if (node.type === "UnaryExpression") return isRawStyleValue(node.argument);
  return node.type === "TemplateLiteral" && node.expressions.length === 0;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Disallow raw colours, sizes and style values in UI code" },
    schema: [],
    messages: {
      raw: "Use a design token from @ce/ui instead of a raw value (CL-UI-01).",
      style: "Style values come from design tokens (var(--token)), not literals (CL-UI-01).",
    },
  },
  create(context) {
    return {
      Literal(node) {
        const parent = node.parent;
        const isModuleSource =
          parent.type === "ImportDeclaration" ||
          parent.type === "ExportAllDeclaration" ||
          parent.type === "ExportNamedDeclaration";
        if (typeof node.value === "string" && !isModuleSource && hasRawValue(node.value)) {
          context.report({ node, messageId: "raw" });
        }
      },
      TemplateElement(node) {
        if (hasRawValue(node.value.raw)) context.report({ node, messageId: "raw" });
      },
      /** @param {EstreeNode & { name?: { name?: unknown }, value?: { type: string, expression?: EstreeNode } | null }} node */
      JSXAttribute(node) {
        const value = node.value;
        if (node.name?.name !== "style" || value?.type !== "JSXExpressionContainer") return;
        const expression = value.expression;
        if (expression?.type !== "ObjectExpression") return;
        for (const property of expression.properties) {
          if (property.type === "Property" && isRawStyleValue(property.value)) {
            context.report({ node: property, messageId: "style" });
          }
        }
      },
    };
  },
};

export default rule;
