// T-048: which pages research reads for a company (AC-F037-1).
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGES, linksOf, pagesToRead, wordsOf } from "./pick.ts";

const HOME = "https://northwind.example/";
const HTML = `<a href="/services">What we do</a> <a href='/team'>Our people</a>
<a href="https://www.northwind.example/jobs#open">Jobs</a> <a href="https://elsewhere.example/careers">Careers</a>
<a href="http://northwind.example/pricing">Plans</a> <a href="/kit.pdf">Brand kit</a> <a href="#top">Top</a>
<a href="/">Home</a> <a href=/blog>Blog</a> <a href="https://shop.northwind.example/">Shop</a>`;

describe("picking pages", () => {
  it("CL-SEC-06 keeps only https links on the company's own site, no assets, fragments or the home page", () => {
    expect(linksOf(HTML, HOME, "northwind.example").map((link) => link.url)).toEqual([
      "https://northwind.example/services",
      "https://northwind.example/team",
      "https://www.northwind.example/jobs",
      "https://northwind.example/blog",
      "https://shop.northwind.example/",
    ]);
  });

  it("AC-F037-1 reads one page per kind the persona names, by its words or common names, within the budget", () => {
    const links = linksOf(HTML, HOME, "northwind.example");
    expect(wordsOf("Careers page")).toContain("jobs");
    expect(pagesToRead(["Careers page", "About page", "Services page"], links, HOME, 5)).toEqual([
      "https://www.northwind.example/jobs",
      "https://northwind.example/team",
      "https://northwind.example/services",
    ]);
    expect(pagesToRead(["Careers page", "About page", "Services page"], links, HOME, 1)).toEqual([
      "https://www.northwind.example/jobs",
    ]);
  });

  it("guesses /<word> for a kind no link names, and reads DEFAULT_PAGES when the persona names none", () => {
    expect(pagesToRead(["Pricing page", "Customers"], [], HOME, 5)).toEqual([
      "https://northwind.example/pricing",
      "https://northwind.example/customers",
    ]);
    expect(pagesToRead([], [], HOME, 5)).toHaveLength(DEFAULT_PAGES.length);
  });
});
