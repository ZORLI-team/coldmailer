// T-048: which pages research reads for a company (AC-F037-1).
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGES, detailsOf, linksOf, outsideLinksOf, pagesToRead, wordsOf } from "./pick.ts";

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
      // CR-189: with room left, the page where they write about their work.
      "https://northwind.example/blog",
    ]);
    expect(pagesToRead(["Careers page", "About page", "Services page"], links, HOME, 1)).toEqual([
      "https://www.northwind.example/jobs",
    ]);
  });

  it("CR-172 reads both the about and the team page when both are linked and there is room", () => {
    const html = `<a href="/careers">Join our team</a><a href="/about">About</a><a href="/team">Team</a>`;
    const links = linksOf(html, HOME, "northwind.example");
    const both = ["https://northwind.example/about", "https://northwind.example/team"];
    expect(pagesToRead(["About page"], links, HOME, 2)).toEqual(both);
    expect(pagesToRead(["About page"], links, HOME, 1)).toEqual(both.slice(0, 1));
    // CR-189: no link names a pricing page, so none is asked for; the jobs are read instead.
    expect(pagesToRead(["Pricing page"], links, HOME, 5)).toEqual([
      "https://northwind.example/careers",
    ]);
  });

  it("guesses /<word> for a kind no link names, and reads DEFAULT_PAGES when the persona names none", () => {
    expect(pagesToRead(["Pricing page", "Customers"], [], HOME, 5)).toEqual([
      "https://northwind.example/pricing",
      "https://northwind.example/customers",
    ]);
    expect(pagesToRead([], [], HOME, 5)).toHaveLength(DEFAULT_PAGES.length);
  });

  it("CR-189 gives what room is left to customers, jobs and news, once each and only when linked", () => {
    const html = `<a href="/prices">Prices</a><a href="/work-with-us">Join</a><a href="/our-work">Work</a>
<a href="/press">Press</a><a href="/case-studies">Case studies</a>`;
    const links = linksOf(html, HOME, "northwind.example");
    const paths = (budget: number) =>
      pagesToRead(["Pricing page"], links, HOME, budget).map((url) => new URL(url).pathname);
    expect(paths(7)).toEqual(["/prices", "/our-work", "/work-with-us", "/press"]);
    expect(paths(2)).toEqual(["/prices", "/our-work"]);
  });

  it("CR-249 reads the contact page last, when it is linked and there is room", () => {
    const html = `<a href="/contact-us">Contact</a><a href="/about">About</a><a href="/news">News</a>`;
    const links = linksOf(html, HOME, "northwind.example");
    const paths = (budget: number) =>
      pagesToRead(["About page"], links, HOME, budget).map((url) => new URL(url).pathname);
    expect(paths(5)).toEqual(["/about", "/news", "/contact-us"]);
    expect(paths(2)).toEqual(["/about", "/news"]);
  });

  it("CR-189 goes on from a list to the first items it names, and only from such a list", () => {
    const html = `<a href="/case-studies/bakery">Bakery</a><a href="/case-studies/florist">Florist</a>
<a href="/case-studies/garage">Garage</a><a href="/contact">Contact</a>`;
    const links = linksOf(html, `${HOME}case-studies`, "northwind.example");
    expect(detailsOf(`${HOME}case-studies`, links)).toEqual([
      "https://northwind.example/case-studies/bakery",
      "https://northwind.example/case-studies/florist",
    ]);
    expect(detailsOf(`${HOME}contact`, links)).toEqual([]);
  });

  it("CR-189 names the public pages elsewhere, but none that needs a sign-in", () => {
    const html = `<a href="https://jobs.example.com/northwind">Jobs</a><a href="https://example.com/">Partner</a>
<a href="https://www.linkedin.com/company/northwind">LinkedIn</a><a href="https://10.0.0.1/x">x</a><a href="/team">Team</a>`;
    expect(outsideLinksOf(html, HOME, "northwind.example")).toEqual([
      "https://jobs.example.com/northwind",
    ]);
  });
});
