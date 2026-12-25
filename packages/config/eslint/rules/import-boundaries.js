// @ts-check
/**
 * Enforces the package graph in docs/ARCHITECTURE.md: which @ce packages may
 * import which, that nothing imports from apps/*, that packages are imported
 * by name rather than by relative path, and which folders may use restricted
 * outside modules (provider SDKs, the BuildBase server SDK, Drizzle).
 */
import { dirname, isAbsolute, resolve } from "node:path";
import { toPosixRelative } from "../../src/workspace.js";
import { isTestFile, repoFile } from "../files.js";
import { ALLOWED_EDGES, DEV_ONLY_PACKAGE, PACKAGE_DIRS, RESTRICTED_MODULES } from "../graph.js";

/** @typedef {import("eslint").Rule.Node} Node */

/** @type {Map<string, string>} */
const DIR_TO_PACKAGE = new Map(Object.entries(PACKAGE_DIRS).map(([name, dir]) => [dir, name]));
/** What a "types+constants" edge may import as values: plain data and pure rules, nothing heavy. */
const VALUE_SUBPATHS = new Set([
  "constants",
  "deployment",
  "time",
  "permissions",
  "app-routes",
  "id-patterns",
  "kinds",
]);
const APP_PACKAGES = new Set(
  Object.entries(PACKAGE_DIRS)
    .filter(([, dir]) => dir.startsWith("apps/"))
    .map(([name]) => name),
);

/**
 * @param {string} rel Path relative to the root.
 * @returns {string} Package name, "root", or "?<dir>" for a folder missing from the graph.
 */
function ownerOf(rel) {
  const match = /^(apps|packages)\/([^/]+)(\/|$)/.exec(rel);
  if (!match) return "root";
  const dir = `${match[1]}/${match[2]}`;
  return DIR_TO_PACKAGE.get(dir) ?? `?${dir}`;
}

/**
 * TypeScript's parser marks type-only imports and exports with
 * importKind/exportKind, which plain ESTree types do not declare.
 * @param {unknown} node
 * @param {"importKind" | "exportKind"} key
 * @returns {boolean}
 */
function isTypeKind(node, key) {
  return /** @type {Record<string, unknown>} */ (node)[key] === "type";
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Enforce the package graph and restricted modules from docs/ARCHITECTURE.md",
    },
    schema: [],
    messages: {
      forbiddenEdge: "{{from}} may not import {{to}} (docs/ARCHITECTURE.md, import rules).",
      typesOnly: "{{from}} may import only types from {{to}}{{extra}}; use `import type`.",
      appImport: "Nothing imports from apps/*: {{to}} is an app.",
      devOnly: "{{to}} is development-only; import it only from tests, fixtures and scripts.",
      deepImport: "Import {{to}} through its package exports, not its src/ folder.",
      unknownPackage: "{{to}} is not a package in docs/ARCHITECTURE.md.",
      unlistedFolder:
        "{{from}} is not in the package graph; add it to docs/ARCHITECTURE.md and eslint/graph.js.",
      crossPackagePath: "Import {{to}} by its package name, not by a relative path.",
      restricted: "{{module}} is not allowed here. {{reason}}",
    },
  },
  create(context) {
    const file = repoFile(context);
    if (file === null) return {};
    const { root, rel } = file;
    const from = ownerOf(rel);
    const testFile = isTestFile(rel);

    /**
     * @param {Node} node
     * @param {string} specifier
     * @param {boolean} typeOnly
     */
    function check(node, specifier, typeOnly) {
      if (/^(node|cloudflare|virtual):/.test(specifier)) return;
      if (specifier.startsWith(".") || isAbsolute(specifier)) {
        checkPath(node, specifier);
        return;
      }
      const internal = /^(@ce\/[^/]+)(?:\/(.*))?$/.exec(specifier);
      if (internal?.[1]) checkInternal(node, internal[1], internal[2] ?? "", typeOnly);
      else checkOutside(node, specifier);
    }

    /**
     * @param {Node} node
     * @param {string} specifier
     */
    function checkPath(node, specifier) {
      const target = toPosixRelative(root, resolve(dirname(resolve(root, rel)), specifier));
      const to = ownerOf(`${target}/`);
      if (to === from) return;
      if (APP_PACKAGES.has(to)) context.report({ node, messageId: "appImport", data: { to } });
      else context.report({ node, messageId: "crossPackagePath", data: { to } });
    }

    /**
     * @param {Node} node
     * @param {string} to
     * @param {string} subpath
     * @param {boolean} typeOnly
     */
    function checkInternal(node, to, subpath, typeOnly) {
      if (!(to in PACKAGE_DIRS))
        return context.report({ node, messageId: "unknownPackage", data: { to } });
      if (to === from) return;
      if (from.startsWith("?"))
        return context.report({ node, messageId: "unlistedFolder", data: { from: from.slice(1) } });
      if (APP_PACKAGES.has(to))
        return context.report({ node, messageId: "appImport", data: { to } });
      if (/(^|\/)src(\/|$)/.test(subpath))
        return context.report({ node, messageId: "deepImport", data: { to } });
      if (to === DEV_ONLY_PACKAGE) {
        if (!testFile && from !== "root")
          context.report({ node, messageId: "devOnly", data: { to } });
        return;
      }
      const edge = ALLOWED_EDGES[from]?.[to];
      if (edge === undefined)
        return context.report({ node, messageId: "forbiddenEdge", data: { from, to } });
      if (edge === "any" || typeOnly) return;
      if (edge === "types+constants" && VALUE_SUBPATHS.has(subpath)) return;
      if (edge === "token-values" && subpath === "token-values") return;
      const extra =
        edge === "types+constants"
          ? ` (and values from ${[...VALUE_SUBPATHS].map((path) => `${to}/${path}`).join(" and ")})`
          : edge === "token-values"
            ? ` (and values from ${to}/token-values)`
            : "";
      context.report({ node, messageId: "typesOnly", data: { from, to, extra } });
    }

    /**
     * @param {Node} node
     * @param {string} specifier
     */
    function checkOutside(node, specifier) {
      const restriction = RESTRICTED_MODULES.find((entry) => entry.pattern.test(specifier));
      if (!restriction || restriction.allowedIn.some((prefix) => rel.startsWith(prefix))) return;
      context.report({
        node,
        messageId: "restricted",
        data: { module: specifier, reason: restriction.reason },
      });
    }

    return {
      ImportDeclaration(node) {
        const typeOnly =
          isTypeKind(node, "importKind") ||
          (node.specifiers.length > 0 &&
            node.specifiers.every(
              (s) => s.type === "ImportSpecifier" && isTypeKind(s, "importKind"),
            ));
        check(node, String(node.source.value), typeOnly);
      },
      ExportNamedDeclaration(node) {
        if (!node.source) return;
        const typeOnly =
          isTypeKind(node, "exportKind") ||
          (node.specifiers.length > 0 && node.specifiers.every((s) => isTypeKind(s, "exportKind")));
        check(node, String(node.source.value), typeOnly);
      },
      ExportAllDeclaration(node) {
        check(node, String(node.source.value), isTypeKind(node, "exportKind"));
      },
      ImportExpression(node) {
        if (node.source.type === "Literal" && typeof node.source.value === "string")
          check(node, node.source.value, false);
      },
      CallExpression(node) {
        const [arg] = node.arguments;
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "require" &&
          arg?.type === "Literal" &&
          typeof arg.value === "string"
        ) {
          check(node, arg.value, false);
        }
      },
    };
  },
};

export default rule;
