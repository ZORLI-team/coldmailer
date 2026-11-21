// @ts-check
/**
 * File and folder names are kebab-case (CL-CODE-07). Under the app's route
 * folders, TanStack Router's file-routing marks are also allowed: `__root`,
 * `_layout`, `-private`, `$param`, a bare `$` and `(group)` folders.
 */
import { repoFile } from "../files.js";

export const ROUTE_DIRS = ["apps/app/src/routes/"];

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ROUTE =
  /^(__|_|-)?[a-z0-9]+(-[a-z0-9]+)*$|^\$([a-zA-Z][a-zA-Z0-9]*)?$|^\([a-z0-9]+(-[a-z0-9]+)*\)$/;

/**
 * @param {string} rel
 * @returns {string[]} Names that break the convention.
 */
export function badNames(rel) {
  const parts = rel.split("/");
  const fileName = parts.pop() ?? "";
  const inPackage = /^(apps|packages)$/.test(parts[0] ?? "");
  const folders = inPackage ? parts.slice(2) : parts;
  const isRoute = ROUTE_DIRS.some((dir) => rel.startsWith(dir));
  const pattern = isRoute ? ROUTE : KEBAB;
  const bad = folders.filter((folder) => !pattern.test(folder));
  if (fileName.startsWith(".")) return bad;
  const stems = fileName.split(".").slice(0, -1);
  if (stems.some((stem, index) => !(index === 0 ? pattern : KEBAB).test(stem))) bad.push(fileName);
  return bad;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "suggestion",
    docs: { description: "Require kebab-case file and folder names" },
    schema: [],
    messages: { badName: "Rename {{name}} to kebab-case (CL-CODE-07)." },
  },
  create(context) {
    const file = repoFile(context);
    if (file === null) return {};
    return {
      Program(node) {
        for (const name of badNames(file.rel))
          context.report({ node, messageId: "badName", data: { name } });
      },
    };
  },
};

export default rule;
