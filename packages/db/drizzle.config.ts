// drizzle-kit: `pnpm --filter @ce/db db:generate` writes the next numbered
// migration from src/schema and locks it (scripts/lock-migrations.js).
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  migrations: { prefix: "index" },
});
