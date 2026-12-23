/**
 * What the persona's tag fields suggest (CR-174). Any other text can be typed;
 * research and fit scoring read the words as they are, so nothing depends on
 * a value being one of these.
 */
import { LOCALE } from "../../../lib/format.ts";

export const TITLE_SUGGESTIONS = [
  "Founder",
  "Co-founder",
  "Owner",
  "Managing Director",
  "CEO",
  "COO",
  "CFO",
  "CTO",
  "CMO",
  "Chief Revenue Officer",
  "Chief Product Officer",
  "General Manager",
  "Head of Finance",
  "Finance Director",
  "Finance Manager",
  "Financial Controller",
  "Head of Operations",
  "Operations Director",
  "Operations Manager",
  "Head of Sales",
  "VP Sales",
  "Sales Director",
  "Sales Manager",
  "Head of Marketing",
  "VP Marketing",
  "Marketing Director",
  "Marketing Manager",
  "Head of Growth",
  "Head of Product",
  "Product Manager",
  "Head of Engineering",
  "VP Engineering",
  "Engineering Manager",
  "IT Director",
  "IT Manager",
  "Head of People",
  "HR Director",
  "HR Manager",
  "Head of Talent",
  "Recruitment Manager",
  "Customer Success Manager",
  "Head of Customer Support",
  "Office Manager",
  "Practice Manager",
  "Procurement Manager",
] as const;

export const INDUSTRY_SUGGESTIONS = [
  "Accounting",
  "Architecture",
  "Automotive",
  "Construction",
  "Consulting",
  "Cybersecurity",
  "Dental practices",
  "Design studios",
  "Ecommerce",
  "Education",
  "Energy",
  "Engineering",
  "Events",
  "Financial services",
  "Fitness and wellness",
  "Food and drink",
  "Healthcare",
  "Hospitality",
  "Insurance",
  "IT services",
  "Law firms",
  "Logistics",
  "Manufacturing",
  "Marketing agencies",
  "Media",
  "Nonprofits",
  "Property management",
  "Real estate",
  "Recruitment",
  "Retail",
  "SaaS",
  "Software development",
  "Telecoms",
  "Travel",
  "Web agencies",
] as const;

export const PAGE_SUGGESTIONS = [
  "About page",
  "Blog",
  "Careers page",
  "Case studies",
  "Contact page",
  "Customers page",
  "Locations page",
  "News page",
  "Partners page",
  "Pricing page",
  "Services page",
  "Team page",
] as const;

/** Wider than a country, and the countries this app's users name most, before the rest. */
const REGIONS = ["Europe", "European Union", "North America", "Latin America", "Middle East"];
const FIRST_COUNTRIES = ["US", "GB", "IN", "CA", "AU", "DE", "FR", "NL", "IE", "SG", "AE"];
const MORE_COUNTRIES = [
  ..."AR AT BE BG BR CH CL CO CR CY CZ DK EE EG ES FI GH GR HK HR HU ID IL IS IT JP KE KR LT LU".split(
    " ",
  ),
  ..."LV MA MT MX MY NG NO NZ PE PH PK PL PT QA RO RS SA SE SI SK TH TR TW UA UY VN ZA".split(" "),
];

/** Countries by name, then regions. */
export function placeSuggestions(): readonly string[] {
  const names = new Intl.DisplayNames(LOCALE, { type: "region" });
  const nameOf = (code: string) => names.of(code) ?? code;
  return [
    ...FIRST_COUNTRIES.map(nameOf),
    ...REGIONS,
    ...MORE_COUNTRIES.map(nameOf).sort((left, right) => left.localeCompare(right, LOCALE)),
  ];
}

/** Company sizes people think in; `most` is "" for no upper end. */
export const STAFF_BANDS = [
  { least: "1", most: "10" },
  { least: "11", most: "50" },
  { least: "51", most: "200" },
  { least: "201", most: "1000" },
  { least: "1001", most: "" },
] as const;
