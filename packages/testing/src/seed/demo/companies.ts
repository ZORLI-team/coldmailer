/**
 * The running example's companies and the people at them, from
 * design/screens (Main, Review, Persona). Every address is on a reserved
 * `.example` domain, so nothing seeded can reach a real person.
 */
import type { DemoCompany, DemoContact } from "./types.ts";

export type CompanyKey =
  "copperleaf" | "northwind" | "lumen" | "harborPine" | "fieldnote" | "blueKettle" | "kiln";

export type CompanyContent = Omit<DemoCompany, "id"> & { key: CompanyKey };
export type ContactContent = Omit<DemoContact, "id" | "companyId"> & {
  key: string;
  company: CompanyKey;
};

const SAVED = "2026-10-30T10:00:00.000Z";

function page(domain: string, path: string, pageTitle: string, quote: string) {
  return { quote, pageTitle, url: `https://${domain}/${path}`, savedAt: SAVED };
}

export const COMPANIES: readonly CompanyContent[] = [
  {
    key: "copperleaf",
    name: "Copperleaf Digital",
    domain: "copperleafdigital.example",
    teamSize: "About 40",
    fit: 84,
    summary: "Digital agency on monthly retainers, hiring an accounts receivable assistant.",
    evidence: [
      page(
        "copperleafdigital.example",
        "careers",
        "Careers page",
        "Now hiring: Accounts Receivable Assistant",
      ),
      page(
        "copperleafdigital.example",
        "services",
        "Services page",
        "Monthly retainers for more than 60 clients",
      ),
    ],
  },
  {
    key: "northwind",
    name: "Northwind Studio",
    domain: "northwindstudio.example",
    teamSize: "About 60",
    fit: 82,
    summary: "Retainer agency of about 60 people, hiring billing help.",
    evidence: [
      page(
        "northwindstudio.example",
        "services",
        "Services page",
        "monthly retainers for 120+ brands",
      ),
      page("northwindstudio.example", "careers", "Careers page", "Now hiring: Billing Coordinator"),
      page("northwindstudio.example", "faq", "Client FAQ page", "we invoice through Xero"),
    ],
  },
  {
    key: "lumen",
    name: "Lumen Works",
    domain: "lumenworks.example",
    teamSize: "About 30",
    fit: 66,
    summary: "Brand studio with a small billing team.",
    evidence: [
      page("lumenworks.example", "about", "About page", "retainer clients across three continents"),
    ],
  },
  {
    key: "harborPine",
    name: "Harbor & Pine Creative",
    domain: "harborandpine.example",
    teamSize: "About 25",
    fit: 72,
    summary: "Creative agency billing most clients monthly.",
    evidence: [page("harborandpine.example", "work", "Work page", "monthly creative retainers")],
  },
  {
    key: "fieldnote",
    name: "Fieldnote Design",
    domain: "fieldnotedesign.example",
    teamSize: "About 20",
    fit: 68,
    summary: "Design studio that invoices through QuickBooks.",
    evidence: [
      page("fieldnotedesign.example", "faq", "FAQ page", "invoices are sent from QuickBooks"),
    ],
  },
  {
    key: "blueKettle",
    name: "Blue Kettle Marketing",
    domain: "bluekettle.example",
    teamSize: "About 35",
    fit: 76,
    summary: "35 staff, Xero, monthly SEO retainers.",
    evidence: [page("bluekettle.example", "seo", "SEO services page", "monthly SEO retainers")],
  },
  {
    key: "kiln",
    name: "Kiln and Co",
    domain: "kilnandco.example",
    teamSize: "About 15",
    fit: 71,
    summary: "Founder-led studio where the founder still chases invoices.",
    evidence: [page("kilnandco.example", "about", "About page", "a founder-led studio since 2015")],
  },
];

export const CONTACTS: readonly ContactContent[] = [
  {
    key: "priya",
    company: "copperleaf",
    name: "Priya Raman",
    title: "Head of Finance",
    email: "priya@copperleafdigital.example",
    status: "replied",
  },
  {
    key: "james",
    company: "copperleaf",
    name: "James Holt",
    title: "Managing Director",
    email: "james@copperleafdigital.example",
    status: "paused",
  },
  {
    key: "ana",
    company: "copperleaf",
    name: "Ana Silva",
    title: "Operations Manager",
    email: "ana@copperleafdigital.example",
    status: "not_contacted",
  },
  {
    key: "daniel",
    company: "northwind",
    name: "Daniel Okafor",
    title: "Operations Director",
    email: "daniel@northwindstudio.example",
    status: "replied",
  },
  {
    key: "lena",
    company: "lumen",
    name: "Lena Fischer",
    title: "Account Director",
    email: "lena@lumenworks.example",
    status: "replied",
  },
  {
    key: "arjun",
    company: "lumen",
    name: "Arjun Mehta",
    title: "Billing Lead",
    email: "arjun@lumenworks.example",
    status: "awaiting_review",
  },
  {
    key: "tom",
    company: "harborPine",
    name: "Tom Becker",
    title: "Founder",
    email: "tom@harborandpine.example",
    status: "replied",
  },
  {
    key: "maya",
    company: "fieldnote",
    name: "Maya Chen",
    title: "Studio Manager",
    email: "maya@fieldnotedesign.example",
    status: "paused",
  },
  {
    key: "rhea",
    company: "blueKettle",
    name: "Rhea Kapoor",
    title: "Finance Manager",
    email: "rhea@bluekettle.example",
    status: "awaiting_review",
  },
  {
    key: "owen",
    company: "kiln",
    name: "Owen Price",
    title: "Founder",
    email: "owen@kilnandco.example",
    status: "awaiting_review",
  },
];
