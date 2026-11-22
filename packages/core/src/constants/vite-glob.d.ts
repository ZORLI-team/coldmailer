/**
 * Vite's `import.meta.glob`, which tests use to read docs/plan/CONSTANTS.md as
 * text: the document is data for the test, not a module of another package.
 */
interface ImportMeta {
  glob<Content>(
    pattern: string,
    options: { query: "?raw"; import: "default"; eager: true },
  ): Record<string, Content>;
}
