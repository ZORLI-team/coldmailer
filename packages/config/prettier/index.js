// @ts-check
/** @type {import("prettier").Config} */
const config = {
  printWidth: 100,
  overrides: [
    { files: ["*.jsonc", "tsconfig.json", "tsconfig/*.json"], options: { trailingComma: "none" } },
  ],
};

export default config;
