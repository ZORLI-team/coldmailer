// T-047: reading messy CSV files and turning rows into candidates
// (AC-F036-1), as pure functions.
import { IMPORT_FIELD_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { parseCsv, separatorOf } from "./csv.ts";
import { checkMapping, guessMapping, mappingByHeader } from "./fields.ts";
import {
  candidatesOfCsv,
  candidatesOfDomains,
  employeesOf,
  listEntries,
  normalizeEmail,
} from "./rows.ts";

function codeOf(call: () => unknown): string | null {
  try {
    call();
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
  return null;
}

describe("parseCsv", () => {
  it("AC-F036-1 reads quoted values with separators, doubled quotes and line breaks, CRLF and CR, and drops a BOM and blank lines", () => {
    const table = parseCsv(
      '﻿Name,Domain,Note\r\n"Kiln, and Co",kilnandco.example,"says ""hi""\nthere"\r\n\r\n  Lumen  , lumenworks.example \rBlue,bluekettle.example',
    );
    expect(table.separator).toBe(",");
    expect(table.headers).toEqual(["Name", "Domain", "Note"]);
    expect(table.rows).toEqual([
      ["Kiln, and Co", "kilnandco.example", 'says "hi"\nthere'],
      ["Lumen", "lumenworks.example", ""],
      ["Blue", "bluekettle.example", ""],
    ]);
  });

  it("AC-F036-1 finds a semicolon or tab separator from the header row, outside quotes", () => {
    expect(separatorOf('"a,b";c;d\n1,2,3')).toBe(";");
    expect(separatorOf("a\tb\tc")).toBe("\t");
    expect(separatorOf("domain")).toBe(",");
    expect(parseCsv("Domain\tName\nkiln.example\tKiln").rows).toEqual([["kiln.example", "Kiln"]]);
  });

  it("AC-F036-1 keeps a quote inside an unquoted value, and pads short rows", () => {
    expect(parseCsv('Name,Size\n27" screens\nx,1,extra').rows).toEqual([
      ['27" screens', ""],
      ["x", "1", "extra"],
    ]);
  });

  it("AC-F036-1 refuses an unterminated quote and a file without a header", () => {
    expect(codeOf(() => parseCsv('Domain\n"kiln.example'))).toBe("import.csv_unreadable");
    expect(codeOf(() => parseCsv("\n \n,,\n"))).toBe("import.csv_unreadable");
  });
});

describe("mapping", () => {
  it("AC-F036-1 guesses fields from headers in any case or spelling, each column once", () => {
    expect(
      guessMapping([
        "Company",
        "Company Website",
        "E-mail",
        "Full Name",
        "Job title",
        "TZ",
        "Notes",
      ]),
    ).toEqual({ company_name: 0, domain: 1, email: 2, name: 3, title: 4, time_zone: 5 });
    expect(guessMapping(["Domain", "Domain"])).toEqual({ domain: 0 });
  });

  it("CR-246 a bare Name is the company's beside a full name, and never overrides it", () => {
    expect(guessMapping(["Domain", "Name", "Email", "Full name"])).toEqual({
      domain: 0,
      company_name: 1,
      email: 2,
      name: 3,
    });
    expect(guessMapping(["Name", "Full name", "Company", "Email"])).toEqual({
      name: 1,
      company_name: 2,
      email: 3,
    });
    // A list of companies, and people beside their company or alone.
    expect(guessMapping(["Name", "Domain", "Industry"])).toEqual({
      company_name: 0,
      domain: 1,
      industry: 2,
    });
    expect(guessMapping(["Name", "Company", "Domain"])).toEqual({
      name: 0,
      company_name: 1,
      domain: 2,
    });
    expect(guessMapping(["Name", "Email"])).toEqual({ name: 0, email: 1 });
    // Either is possible here, so the person says which; the parts already name them.
    expect(guessMapping(["Name", "First name", "Last name", "Email"])).toEqual({
      first_name: 1,
      last_name: 2,
      email: 3,
    });
  });

  it("AC-F036-1 refuses a column out of range or used twice, and a mapping with no domain or email", () => {
    expect(codeOf(() => checkMapping({ domain: 3 }, 3))).toBe("import.bad_mapping");
    expect(codeOf(() => checkMapping({ domain: 0, email: 0 }, 3))).toBe("import.bad_mapping");
    expect(codeOf(() => checkMapping({ name: 0 }, 3))).toBe("import.no_domain_column");
    expect(checkMapping({ email: 1 }, 3)).toEqual({ email: 1 });
    expect(mappingByHeader({ email: 1 }, ["A", "Mail"])).toEqual({ email: "Mail" });
  });
});

describe("candidates", () => {
  it("AC-F036-1 takes the company domain from a work address when there is no domain column, never from webmail", () => {
    const table = parseCsv("Email,Name\nowen@KilnAndCo.example,Owen\nsam@gmail.com,Sam\n,Nobody");
    const { companies, contacts, skipped } = candidatesOfCsv(table, guessMapping(table.headers));
    expect(companies.map((company) => company.domain)).toEqual(["kilnandco.example"]);
    expect(contacts).toMatchObject([{ email: "owen@kilnandco.example", name: "Owen", row: 1 }]);
    expect(skipped).toEqual([
      { row: 2, part: "company", reason: "personal_email_domain" },
      { row: 3, part: "company", reason: "missing_domain" },
    ]);
  });

  it("AC-F036-1 skips a row with a value longer than an import keeps", () => {
    const long = "x".repeat(IMPORT_FIELD_MAX_CHARACTERS + 1);
    const table = parseCsv(`Domain,Name\nkiln.example,${long}`);
    expect(candidatesOfCsv(table, { domain: 0, name: 1 }).skipped).toEqual([
      { row: 1, part: "company", reason: "value_too_long" },
    ]);
  });

  it("AC-F036-1 reads team sizes, addresses and pasted lists", () => {
    expect(employeesOf("About 40")).toBe(40);
    expect(employeesOf("1,200")).toBe(1200);
    expect(employeesOf("11-50")).toBe(11);
    // CR-223: written short.
    expect(employeesOf("1.5k")).toBe(1500);
    expect(employeesOf("10K+")).toBe(10_000);
    expect(employeesOf("unknown")).toBeNull();
    expect(normalizeEmail(" Priya@Copperleaf.EXAMPLE ")).toBe("priya@copperleaf.example");
    expect(normalizeEmail("owen at kiln")).toBeNull();
    expect(normalizeEmail("a@localhost")).toBeNull();
    expect(listEntries("a.example, b.example;c.example\n\n d.example")).toEqual([
      "a.example",
      "b.example",
      "c.example",
      "d.example",
    ]);
    expect(candidatesOfDomains("A.example a.example").skipped).toEqual([
      { row: 2, part: "company", reason: "duplicate_in_file" },
    ]);
  });
});
