/**
 * Job titles: whether a line of a page reads as one, which seniority level
 * of the persona feature's list it is (founder, c_level, vice_president,
 * head, director, manager, individual), and whether a person matches a
 * persona (AC-F039-1): a title naming one of the persona's titles comes
 * first, then a seniority level the persona lists; a person whose title
 * matches neither does not match. A persona that names no titles and no
 * seniority takes anyone with a title. The common German, French, Spanish,
 * Portuguese, Italian and Dutch words for these levels count too, with or
 * without their accents (CR-249).
 */
import type { SeniorityLevel } from "../../personas/index.ts";

/** The words for a level on sites in other languages, accents removed (CR-249). */
const FOUNDER_ELSEWHERE =
  "grunder grunderin inhaber inhaberin fondateur fondatrice cofondateur cofondatrice proprietaire fundador fundadora propietario propietaria proprietario proprietaria fondatore titolare oprichter eigenaar".split(
    " ",
  );
const CHIEF_ELSEWHERE = "geschaftsfuhrer geschaftsfuhrerin gerant gerante".split(" ");
const HEAD_ELSEWHERE = "leiter leiterin".split(" ");
const DIRECTOR_ELSEWHERE =
  "directeur directrice directora diretor diretora direttore direttrice direktor direktorin".split(
    " ",
  );
const MANAGER_ELSEWHERE = "responsable responsabile gerente".split(" ");

/** The words that make a line a job title. */
const TITLE_WORDS: readonly string[] = [
  "founder",
  "co-founder",
  "cofounder",
  "owner",
  "chief",
  "ceo",
  "cto",
  "cfo",
  "coo",
  "cmo",
  "cro",
  "cio",
  "president",
  "vp",
  "svp",
  "evp",
  "head",
  "director",
  "manager",
  "lead",
  "partner",
  "principal",
  "officer",
  "coordinator",
  "designer",
  "engineer",
  "developer",
  "consultant",
  "specialist",
  "strategist",
  "producer",
  "accountant",
  "controller",
  "analyst",
  "associate",
  "executive",
  "administrator",
  "assistant",
  "recruiter",
  "editor",
  "writer",
  "marketer",
  "advisor",
  "architect",
  "chairman",
  "chairwoman",
  ...FOUNDER_ELSEWHERE,
  ...CHIEF_ELSEWHERE,
  ...HEAD_ELSEWHERE,
  ...DIRECTOR_ELSEWHERE,
  ...MANAGER_ELSEWHERE,
];

/** Seniority levels in the order they are tried; the first whose words a title holds wins. */
const LEVEL_WORDS: readonly (readonly [SeniorityLevel, readonly string[]])[] = [
  ["founder", ["founder", "co-founder", "cofounder", "owner", ...FOUNDER_ELSEWHERE]],
  [
    "c_level",
    ["chief", "ceo", "cto", "cfo", "coo", "cmo", "cro", "cio", "president", ...CHIEF_ELSEWHERE],
  ],
  ["vice_president", ["vp", "svp", "evp", "vice president"]],
  ["head", ["head", ...HEAD_ELSEWHERE]],
  ["director", ["director", ...DIRECTOR_ELSEWHERE]],
  ["manager", ["manager", "lead", "partner", "principal", ...MANAGER_ELSEWHERE]],
];

const LONGEST_TITLE = 100;
const MOST_TITLE_WORDS = 12;

function words(text: string): string {
  return ` ${text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, " ")
    .trim()} `;
}

const holds = (text: string, phrase: string) => words(text).includes(` ${phrase} `);

/** True when `line` reads as a job title. */
export function isTitle(line: string): boolean {
  const text = line.trim();
  if (text === "" || text.length > LONGEST_TITLE) return false;
  if (text.split(/\s+/).length > MOST_TITLE_WORDS) return false;
  return TITLE_WORDS.some((word) => holds(text, word));
}

/** The seniority level of a title; `individual` when no level's words are in it. */
export function seniorityOf(title: string): SeniorityLevel {
  // "Vice President" also holds "president": the vice president level is checked by phrase first.
  if (holds(title, "vice president")) return "vice_president";
  for (const [level, phrases] of LEVEL_WORDS)
    if (phrases.some((phrase) => holds(title, phrase))) return level;
  return "individual";
}

export interface PersonaTargets {
  readonly titles: readonly string[];
  readonly seniority: readonly string[];
  /** Whether someone without a title matches too, such as an article's author (CR-255). */
  readonly untitled?: boolean;
}

/** How well a title matches the persona: 0 a named title, 1 a listed seniority, 2 no title where that is fine, null no match. */
export function personaRank(title: string | null, persona: PersonaTargets): number | null {
  if (title === null) return persona.untitled === true ? 2 : null;
  if (persona.titles.length === 0 && persona.seniority.length === 0) return 1;
  if (persona.titles.some((wanted) => holds(title, words(wanted).trim()))) return 0;
  return persona.seniority.includes(seniorityOf(title)) ? 1 : null;
}
