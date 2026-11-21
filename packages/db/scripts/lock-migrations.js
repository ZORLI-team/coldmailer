#!/usr/bin/env node
// @ts-check
/**
 * Locks new migrations: writes migrations/locks/<file>.sha256 for every
 * migration that has no lock yet. It never rewrites an existing lock, so an
 * edited migration keeps failing the guard (src/migrations/guard.ts).
 * Run by `pnpm --filter @ce/db db:generate` after drizzle-kit.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const migrations = join(import.meta.dirname, "..", "migrations");
const locks = join(migrations, "locks");
mkdirSync(locks, { recursive: true });

for (const name of readdirSync(migrations)
  .filter((file) => file.endsWith(".sql"))
  .sort()) {
  const lock = join(locks, `${name}.sha256`);
  if (existsSync(lock)) continue;
  const text = readFileSync(join(migrations, name), "utf8").replace(/\r\n/g, "\n");
  writeFileSync(lock, `${createHash("sha256").update(text).digest("hex")}\n`);
  process.stdout.write(`locked ${name}\n`);
}
