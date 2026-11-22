/** Vite's `import.meta.glob`, used to read the committed migrations and wrangler.jsonc as text. */
interface ImportMeta {
  glob<Content>(
    pattern: string | string[],
    options: { query: "?raw"; import: "default"; eager: true },
  ): Record<string, Content>;
}
