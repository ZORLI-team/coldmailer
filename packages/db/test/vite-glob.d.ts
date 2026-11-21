/** Vite's `import.meta.glob`, which the migration guard test uses to read the migrations folder as text. */
interface ImportMeta {
  glob<Content>(
    pattern: string,
    options: { query: "?raw"; import: "default"; eager: true },
  ): Record<string, Content>;
}
