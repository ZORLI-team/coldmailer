import { describe, expect, it } from "vitest";
import journal from "../migrations/meta/_journal.json";
import { checkMigrations, migrationHash, type MigrationFolder } from "../src/migrations/index.ts";

function byFileName(files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([path, text]) => [path.split("/").pop() ?? path, text]),
  );
}

const folder: MigrationFolder = {
  sql: byFileName(
    import.meta.glob<string>("../migrations/*.sql", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ),
  locks: byFileName(
    import.meta.glob<string>("../migrations/locks/*.sha256", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ),
  journal,
};

function edited(
  change: (copy: {
    sql: Record<string, string>;
    locks: Record<string, string>;
    journal: { entries: { idx: number; tag: string }[] };
  }) => void,
): MigrationFolder {
  const copy = {
    sql: { ...folder.sql },
    locks: { ...folder.locks },
    journal: { entries: [...folder.journal.entries] },
  };
  change(copy);
  return copy;
}

describe("migration guard", () => {
  it("AC-F004-4 accepts the committed migrations, starting at 0001", async () => {
    expect(Object.keys(folder.sql)[0]).toBe("0001_base.sql");
    expect(await checkMigrations(folder)).toEqual([]);
  });

  it("AC-F004-4 fails when an existing migration is edited", async () => {
    const problems = await checkMigrations(
      edited((copy) => {
        copy.sql["0001_base.sql"] =
          `${copy.sql["0001_base.sql"] ?? ""}\nALTER TABLE settings ADD note text;`;
      }),
    );
    expect(problems).toEqual([
      "0001_base.sql was changed after it was applied; add a new migration instead.",
    ]);
  });

  it("AC-F004-4 fails when a migration is deleted, renamed or not locked", async () => {
    const deleted = await checkMigrations(
      edited((copy) => {
        delete copy.sql["0001_base.sql"];
        copy.journal.entries = [];
      }),
    );
    expect(deleted).toEqual([
      "0001_base.sql was locked but is missing; migrations are never deleted or renamed.",
    ]);

    const unlocked = await checkMigrations(
      edited((copy) => {
        copy.sql["0002_next.sql"] = "CREATE TABLE next (id text);";
        copy.journal.entries.push({ idx: 2, tag: "0002_next" });
      }),
    );
    expect(unlocked).toEqual([
      "0002_next.sql is not locked: run `pnpm --filter @ce/db db:generate`.",
    ]);
  });

  it("AC-F004-4 fails when numbering or drizzle-kit's journal disagree with the files", async () => {
    const text = "CREATE TABLE later (id text);";
    const skipped = await checkMigrations(
      edited((copy) => {
        copy.sql["0003_later.sql"] = text;
        copy.locks["0003_later.sql.sha256"] = "";
      }),
    );
    expect(skipped).toEqual(
      expect.arrayContaining([
        "0003_later.sql is out of sequence: expected number 2.",
        "0003_later.sql was changed after it was applied; add a new migration instead.",
        expect.stringMatching(/^meta\/_journal\.json lists 0001_base\.sql but the folder has/),
      ]),
    );
    const badName = await checkMigrations(
      edited((copy) => {
        copy.sql["0002 Bad.sql"] = text;
      }),
    );
    expect(badName).toContain("0002 Bad.sql is not named NNNN_snake_case.sql.");
  });

  it("hashes text with normalised line endings", async () => {
    expect(await migrationHash("a;\r\nb;")).toBe(await migrationHash("a;\nb;"));
    expect(await migrationHash("a;")).toMatch(/^[0-9a-f]{64}$/);
  });
});
