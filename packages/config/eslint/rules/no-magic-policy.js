// @ts-check
/**
 * Policy numbers come from @ce/core/constants (CL-CODE-03). Flags:
 * - redefining a constant from docs/plan/CONSTANTS.md under its own name;
 * - a number literal (other than 0 and 1) given to a name that reads like a
 *   policy (cap, limit, ttl, delay, retries, window, seconds...), unless the
 *   name is a unit conversion ("per", as in MS_PER_SECOND);
 * - literal durations passed to setTimeout, setInterval or a Workflow's
 *   step.sleep.
 */
import { policyConstantNames } from "../policy-names.js";
import { repoFile } from "../files.js";

/** @typedef {import("estree").Node} EstreeNode */

const POLICY_WORDS = new Set(
  (
    "cap caps limit limits max min maximum minimum threshold ttl timeout delay delays interval retry retries " +
    "attempts window budget quota ratio rate seconds secs minutes mins hours days ms millis milliseconds size " +
    "spacing expiration expiry cooldown backoff characters"
  ).split(" "),
);
const DURATION_TEXT =
  /^\s*\d+(\.\d+)?\s*(ms|milliseconds?|seconds?|minutes?|hours?|days?|weeks?)\s*$/i;

/**
 * @param {string} name
 * @returns {string[]}
 */
export function nameWords(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

/**
 * @param {string} name
 * @returns {boolean}
 */
export function soundsLikePolicy(name) {
  const words = nameWords(name);
  return !words.includes("per") && words.some((word) => POLICY_WORDS.has(word));
}

/**
 * Number literals in a pure numeric expression (`30`, `-5`, `60 * 60`,
 * `Math.max(A, 86_400)`), or null. A call counts when one of its arguments is
 * such an expression, so wrapping a number in a call does not hide it.
 * @param {EstreeNode} node
 * @returns {number[] | null}
 */
function numbersIn(node) {
  if (node.type === "Literal") return typeof node.value === "number" ? [node.value] : null;
  if (node.type === "UnaryExpression" && node.operator === "-") return numbersIn(node.argument);
  if (node.type === "BinaryExpression" && node.left.type !== "PrivateIdentifier") {
    const left = numbersIn(node.left);
    const right = numbersIn(node.right);
    return left && right ? [...left, ...right] : null;
  }
  if (node.type === "CallExpression") {
    const found = node.arguments.flatMap((argument) =>
      argument.type === "SpreadElement" ? [] : (numbersIn(argument) ?? []),
    );
    return found.length > 0 ? found : null;
  }
  return null;
}

/**
 * @param {EstreeNode} node
 * @returns {boolean}
 */
function isMagicNumber(node) {
  const numbers = numbersIn(node);
  return numbers !== null && numbers.some((value) => value !== 0 && value !== 1);
}

/**
 * @param {EstreeNode} node
 * @returns {boolean}
 */
function isLiteralValue(node) {
  return node.type === "Literal" || node.type === "ArrayExpression" || numbersIn(node) !== null;
}

/**
 * @param {EstreeNode} key
 * @returns {string | null}
 */
function keyName(key) {
  if (key.type === "Identifier") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Disallow policy numbers written as literals" },
    schema: [],
    messages: {
      redefined: "{{name}} is a policy constant: import it from @ce/core/constants (CL-CODE-03).",
      literal:
        "{{name}} looks like a policy number: add it to docs/plan/CONSTANTS.md and @ce/core/constants (CL-CODE-03).",
      duration: "Literal duration: take it from @ce/core/constants (CL-CODE-03).",
    },
  },
  create(context) {
    const file = repoFile(context);
    const constants = file === null ? new Set() : policyConstantNames(file.root);

    /**
     * @param {EstreeNode} reportAt
     * @param {string | null} name
     * @param {EstreeNode | null | undefined} value
     */
    function checkNamed(reportAt, name, value) {
      if (name === null || !value) return;
      if (constants.has(name) && isLiteralValue(value))
        context.report({ node: reportAt, messageId: "redefined", data: { name } });
      else if (soundsLikePolicy(name) && isMagicNumber(value))
        context.report({ node: value, messageId: "literal", data: { name } });
    }

    return {
      VariableDeclarator(node) {
        if (node.id.type === "Identifier") checkNamed(node, node.id.name, node.init);
      },
      Property(node) {
        if (node.parent.type === "ObjectExpression" && !node.shorthand)
          checkNamed(node, keyName(node.key), node.value);
      },
      PropertyDefinition(node) {
        checkNamed(node, keyName(node.key), node.value);
      },
      AssignmentExpression(node) {
        const target = node.left;
        if (target.type === "Identifier") checkNamed(node, target.name, node.right);
        else if (target.type === "MemberExpression" && !target.computed)
          checkNamed(node, keyName(target.property), node.right);
      },
      AssignmentPattern(node) {
        if (node.left.type === "Identifier") checkNamed(node, node.left.name, node.right);
      },
      CallExpression(node) {
        const callee = node.callee;
        const timer =
          callee.type === "Identifier" &&
          (callee.name === "setTimeout" || callee.name === "setInterval");
        const sleep =
          callee.type === "MemberExpression" &&
          !callee.computed &&
          keyName(callee.property) === "sleep";
        const duration = timer || sleep ? node.arguments[1] : undefined;
        if (!duration) return;
        const textual =
          duration.type === "Literal" &&
          typeof duration.value === "string" &&
          DURATION_TEXT.test(duration.value);
        if (textual || isMagicNumber(duration))
          context.report({ node: duration, messageId: "duration" });
      },
    };
  },
};

export default rule;
