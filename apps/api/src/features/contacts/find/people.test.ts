// T-050: people on a saved page (AC-F039-1): JSON-LD Person entries, team
// cards, the addresses at the company's domain, and who matches a persona,
// within MAX_CONTACTS_PER_COMPANY. Read without a model; nothing on the
// page is followed.
import {
  CONTACT_PAGE_PEOPLE_MAX,
  MAX_CONTACTS_PER_COMPANY,
  OFFER_PAGE_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { learnedFor, pickPeople, type ReadPage } from "./choose.ts";
import { isSharedAddress, sharedAddressAmong } from "./shared.ts";
import { addressesIn, cardPeople, isName, jsonLdPeople, readPage } from "./people.ts";
import { knownRank, isTitle, personaRank, seniorityOf } from "./titles.ts";

const DOMAIN = "lumenworks.example";
const TEAM = `<html><head>
<script type="application/ld+json">[{"@type":"Person","name":"Lena Fischer","jobTitle":"Founder & CEO",
"email":"lena.fischer@${DOMAIN}"},{"@type":["Person"],"name":"Ghost"},{"@type":"Organization","name":"Lumen Works"}]</script>
<script type="application/ld+json">{not json</script></head><body>
<h2>Our Team</h2>
<div><h3>Arjun Mehta</h3><p>Head of Operations</p><a href="mailto:arjun.mehta@${DOMAIN}">Write</a></div>
<p>Maya Okoro, Finance Manager</p>
<p>Sam Reed – Junior Designer</p>
<p>Contact us at hello&#64;${DOMAIN} or press@other.example</p>
</body></html>`;

const PERSONA = {
  titles: ["Head of Finance", "Finance Manager", "Operations Director", "Founder"],
  seniority: ["founder", "head", "director", "manager"],
};

describe("people on a saved page", () => {
  it("CR-222 an address that fits two people on the page is nobody's", () => {
    const cards =
      "<p>John Smith</p><p>Chief Executive Officer</p><p>Jane Smith</p><p>Head of Finance</p>";
    const shown = (address: string) =>
      readPage(`<body>${cards}<a href="mailto:${address}">Write to us</a></body>`, DOMAIN).people;
    expect(shown(`jsmith@${DOMAIN}`).map(({ address }) => address)).toEqual([null, null]);
    expect(shown(`jane.smith@${DOMAIN}`).map(({ address }) => address)).toEqual([
      null,
      `jane.smith@${DOMAIN}`,
    ]);
  });

  it("AC-F039-1 reads JSON-LD people, team cards and the page's addresses at the domain", () => {
    const reading = readPage(TEAM, DOMAIN);
    expect(reading.people).toEqual([
      { name: "Lena Fischer", title: "Founder & CEO", address: `lena.fischer@${DOMAIN}` },
      { name: "Ghost", title: null, address: null },
      { name: "Arjun Mehta", title: "Head of Operations", address: `arjun.mehta@${DOMAIN}` },
      { name: "Maya Okoro", title: "Finance Manager", address: null },
      { name: "Sam Reed", title: "Junior Designer", address: null },
    ]);
    expect(reading.addresses).toEqual([
      `lena.fischer@${DOMAIN}`,
      `arjun.mehta@${DOMAIN}`,
      `hello@${DOMAIN}`,
    ]);
  });

  it("AC-F039-1 tells names and titles from headings and other lines", () => {
    expect(isName("Priya Shah")).toBe(true);
    expect(isName("Zoë O'Brien-Hall")).toBe(true);
    expect(isName("Our Team")).toBe(false);
    expect(isName("Head Of Finance")).toBe(false);
    expect(isName("priya shah")).toBe(false);
    expect(isName("Priya")).toBe(false);
    expect(isTitle("VP, Finance")).toBe(true);
    expect(isTitle("We are hiring")).toBe(false);
    expect(jsonLdPeople("<script type='application/ld+json'>null</script>")).toEqual([]);
    expect(addressesIn(`mailto:Priya@${DOMAIN}`, DOMAIN)).toEqual([`priya@${DOMAIN}`]);
  });

  it(`AC-F039-1 reads at most CONTACT_PAGE_PEOPLE_MAX people from one page`, () => {
    const surname = (at: number) =>
      String.fromCharCode(65 + (at % 26)) + String.fromCharCode(97 + Math.floor(at / 26));
    const cards = Array.from(
      { length: CONTACT_PAGE_PEOPLE_MAX + 5 },
      (_, at) => `<h3>Person ${surname(at)}x</h3><p>Manager</p>`,
    ).join("");
    expect(readPage(`<body>${cards}</body>`, DOMAIN).people).toHaveLength(CONTACT_PAGE_PEOPLE_MAX);
  });

  it("AC-F039-1 reads a title's seniority and ranks people against the persona", () => {
    expect(seniorityOf("Co-founder")).toBe("founder");
    expect(seniorityOf("Chief Financial Officer")).toBe("c_level");
    expect(seniorityOf("Vice President, Sales")).toBe("vice_president");
    expect(seniorityOf("Head of Operations")).toBe("head");
    expect(seniorityOf("Art Director")).toBe("director");
    expect(seniorityOf("Billing Coordinator")).toBe("individual");
    expect(personaRank("Finance Manager", PERSONA)).toBe(0);
    expect(personaRank("Head of Operations", PERSONA)).toBe(1);
    expect(personaRank("Junior Designer", PERSONA)).toBeNull();
    expect(personaRank(null, PERSONA)).toBeNull();
    expect(personaRank("Designer", { titles: [], seniority: [] })).toBe(1);
  });

  it("AC-F039-1 picks named titles first, then seniority, new to the company, within MAX_CONTACTS_PER_COMPANY", () => {
    const pages: ReadPage[] = [{ url: `https://${DOMAIN}/team`, reading: readPage(TEAM, DOMAIN) }];
    const picked = pickPeople(pages, [], PERSONA);
    expect(picked.map((person) => person.name)).toEqual([
      "Lena Fischer",
      "Maya Okoro",
      "Arjun Mehta",
    ]);
    expect(picked).toHaveLength(MAX_CONTACTS_PER_COMPANY);
    expect(picked[0]?.page).toBe(`https://${DOMAIN}/team`);
    // A known person is not picked again, and counts against the cap.
    const known = [{ name: "maya okoro", email: null }];
    expect(pickPeople(pages, known, PERSONA).map((person) => person.name)).toEqual([
      "Lena Fischer",
      "Arjun Mehta",
    ]);
    const full = Array.from({ length: MAX_CONTACTS_PER_COMPANY }, () => ({
      name: null,
      email: null,
    }));
    expect(pickPeople(pages, full, PERSONA)).toEqual([]);
    // The domain's pattern comes from the page's addresses beside names.
    expect(learnedFor(DOMAIN, pages, [])).toEqual({
      pattern: "first.last",
      examples: 2,
      confident: true,
    });
  });

  it("CR-256 judges people the company has by their title, and by who added them without one", () => {
    const rank = (title: string | null, foundOn: string | null, untitled = false) =>
      knownRank({ title, foundOn }, { titles: ["Partnerships Manager"], seniority: [], untitled });
    expect(rank("Partnerships Manager", null)).toBe(0);
    expect(rank("Head of Sales", null)).toBeNull();
    expect(rank(null, null)).toBe(3);
    expect(rank(" ", null)).toBe(3);
    // Research kept an article's author for a persona that takes people without a title.
    expect(rank(null, `https://${DOMAIN}/blog/post`)).toBeNull();
    expect(rank(null, `https://${DOMAIN}/blog/post`, true)).toBe(2);
  });

  it("CR-249 reads a title above or before the name, and gives nobody the next person's title", () => {
    const of = (body: string) =>
      cardPeople(`<body>${body}</body>`).map(({ name, title }) => [name, title]);
    const lines = (...each: string[]) => of(each.map((line) => `<p>${line}</p>`).join(""));
    expect(lines("Founder", "Priya Shah", "Operations Director", "Tom Becker")).toEqual([
      ["Priya Shah", "Founder"],
      ["Tom Becker", "Operations Director"],
    ]);
    expect(lines("Managing Director: Tom Becker")).toEqual([["Tom Becker", "Managing Director"]]);
    expect(lines("Partner Brand kit", "Northwind Studio", "What we do")).toEqual([]);
    // Name first stays name first, also under a line that mentions a title.
    expect(lines("Speak with a manager today.", "Priya Shah", "Founder", "Tom Becker")).toEqual([
      ["Priya Shah", "Founder"],
    ]);
    expect(lines("Priya Shah", "Founder", "Tom Becker", "Operations Director")).toEqual([
      ["Priya Shah", "Founder"],
      ["Tom Becker", "Operations Director"],
    ]);
  });

  it("CR-249 reads cards made of table cells, captions and parts side by side, and long pages to the end", () => {
    const of = (body: string) =>
      cardPeople(`<body>${body}</body>`).map(({ name, title }) => [name, title]);
    const priya = [["Priya Shah", "Founder"]];
    expect(of("<table><tr><td>Priya Shah</td><td>Founder</td></tr></table>")).toEqual(priya);
    expect(of("<dl><dt>Priya Shah</dt><dd>Founder</dd></dl>")).toEqual(priya);
    expect(of("<strong>Priya Shah</strong> <span>Founder</span>")).toEqual(priya);
    expect(of("<h3><span>Priya</span> <span>Shah</span></h3><p>Founder</p>")).toEqual(priya);
    expect(of(`<a href="/m">Mail</a><h3>Priya Shah</h3><p>Founder</p>`)).toEqual(priya);
    expect(of(`<a href="/a">Case Studies</a> <a href="/b">Partner programme</a>`)).toEqual([]);
    const long = `<p>${"word ".repeat(OFFER_PAGE_TEXT_MAX_CHARACTERS / 4)}</p>`;
    expect(of(`${long}<h3>Priya Shah</h3><p>Founder</p>`)).toEqual(priya);
  });

  it("CR-249 reads names with small words inside, and titles in other languages", () => {
    expect(isName("Ludwig van der Berg")).toBe(true);
    expect(isName("Ana de la Cruz")).toBe(true);
    expect(isName("van der Berg")).toBe(false);
    expect(isName("Priya shah")).toBe(false);
    expect(seniorityOf("Geschäftsführerin")).toBe("c_level");
    expect(seniorityOf("Gérant")).toBe("c_level");
    expect(seniorityOf("Fondatrice")).toBe("founder");
    expect(seniorityOf("Leiter Finanzen")).toBe("head");
    expect(seniorityOf("Directora de Operaciones")).toBe("director");
    expect(isTitle("Geschäftsführer")).toBe(true);
    expect(personaRank("Geschäftsführer", { titles: ["geschäftsführer"], seniority: [] })).toBe(0);
  });

  it("CR-172 a shared inbox is offered, never one for jobs or support", () => {
    expect(isSharedAddress(`Info@${DOMAIN}`)).toBe(true);
    expect(isSharedAddress(`priya@${DOMAIN}`)).toBe(false);
    expect(sharedAddressAmong([`jobs@${DOMAIN}`, `priya@${DOMAIN}`])).toBeNull();
    expect(sharedAddressAmong([`sales@${DOMAIN}`, `info@${DOMAIN}`])).toBe(`info@${DOMAIN}`);
  });
});
