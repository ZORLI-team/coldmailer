// @ts-check
/**
 * No commented-out code (CL-CODE-08). A comment line counts as code when it
 * has a statement's shape: it ends with `;`, opens or closes a block, or is an
 * import, declaration, call or control-flow header. JSDoc blocks and tool
 * directives are left alone.
 */

const DIRECTIVE =
  /^\s*(eslint|@ts-|prettier-ignore|c8 |istanbul |v8 |#__PURE__|@__PURE__|global |<reference )/;

const CODE_LINE = [
  /;\s*$/,
  /^[{}]/,
  /\{\s*$/,
  /^(import|export)\s.+\sfrom\s+["']/,
  /^(const|let|var)\s+[\w${}[\],\s]+=/,
  /^(await|return)\s+[\w$.]+\(.*\)$/,
  /^[\w$.]+\(.*\)$/,
  /^(if|for|while|switch)\s*\(.*\)\s*\{?$/,
];

/**
 * @param {string} text Comment text without the comment markers.
 * @returns {boolean}
 */
export function looksLikeCode(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/, "").trim())
    .some((line) => line.length > 0 && CODE_LINE.some((pattern) => pattern.test(line)));
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "suggestion",
    docs: { description: "Disallow commented-out code" },
    schema: [],
    messages: { commentedCode: "Delete commented-out code; git keeps the history (CL-CODE-08)." },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const isJsDoc = comment.type === "Block" && comment.value.startsWith("*");
          if (isJsDoc || DIRECTIVE.test(comment.value) || !comment.loc) continue;
          if (looksLikeCode(comment.value))
            context.report({ loc: comment.loc, messageId: "commentedCode" });
        }
      },
    };
  },
};

export default rule;
