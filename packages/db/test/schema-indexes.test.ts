// CL-DATA-02, from the schema itself (the Workers migration test checks the
// applied tables): every table has an index (or a primary key) that starts
// with `workspace_id`, so a scoped query can use it.
import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import * as schema from "../src/schema/index.ts";

const firstColumn = (column: unknown) =>
  typeof column === "object" && column !== null && "name" in column ? column.name : null;

describe("the schema's indexes", () => {
  it("CL-DATA-02 every table has an index that starts with workspace_id", () => {
    const tables: SQLiteTable[] = Object.values(schema);
    for (const table of tables) {
      const { name, indexes, primaryKeys } = getTableConfig(table);
      const leading = [
        ...indexes.map((index) => firstColumn(index.config.columns[0])),
        ...primaryKeys.map((key) => firstColumn(key.columns[0])),
      ];
      expect(leading, name).toContain("workspace_id");
    }
  });
});
