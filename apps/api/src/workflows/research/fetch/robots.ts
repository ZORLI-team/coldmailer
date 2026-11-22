/**
 * robots.txt (RFC 9309), as research honours it (AC-F037-1): the group for
 * our product token, or else the `*` group; the longest matching rule wins,
 * and `Allow` wins a tie; `*` matches any characters and `$` ends a rule.
 * A robots.txt that is missing or refused (any 4xx) allows everything; one
 * that cannot be read (5xx, no answer) disallows everything, as the RFC
 * asks. Comments, blank lines and unknown lines are skipped.
 */
import { BRAND } from "@ce/brand";

/** The product token research names in its user agent and looks for in robots.txt (the brand's machine name). */
export const RESEARCH_AGENT_TOKEN = `${BRAND.slug}-research`;
export const RESEARCH_USER_AGENT = `Mozilla/5.0 (compatible; ${RESEARCH_AGENT_TOKEN}/1.0)`;

interface Rule {
  readonly allow: boolean;
  readonly pattern: string;
  readonly matcher: RegExp;
}

export interface Robots {
  /** Whether research may read `path` (path and query of an address). */
  allows(path: string): boolean;
}

export const ALLOW_ALL: Robots = Object.freeze({ allows: () => true });
/** A robots.txt that could not be read (5xx, no answer): nothing may be read, and the site counts as unreachable. */
export const UNREACHABLE: Robots = Object.freeze({ allows: () => false });

function matcherOf(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

interface Group {
  readonly agents: string[];
  readonly rules: Rule[];
}

function groupsOf(text: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let collectingAgents = false;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (current === null || !collectingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      collectingAgents = true;
    } else if ((field === "allow" || field === "disallow") && current !== null) {
      collectingAgents = false;
      // An empty Disallow allows everything; it adds no rule.
      if (value !== "")
        current.rules.push({ allow: field === "allow", pattern: value, matcher: matcherOf(value) });
    }
  }
  return groups;
}

/** The rules of a robots.txt for research. */
export function parseRobots(text: string): Robots {
  const groups = groupsOf(text);
  const ours = groups.filter((group) => group.agents.includes(RESEARCH_AGENT_TOKEN));
  const chosen = ours.length > 0 ? ours : groups.filter((group) => group.agents.includes("*"));
  const rules = chosen.flatMap((group) => group.rules);
  return Object.freeze({
    allows(path: string) {
      let best: Rule | null = null;
      for (const rule of rules) {
        if (!rule.matcher.test(path)) continue;
        if (
          best === null ||
          rule.pattern.length > best.pattern.length ||
          (rule.pattern.length === best.pattern.length && rule.allow)
        )
          best = rule;
      }
      return best === null || best.allow;
    },
  });
}

/** What a robots.txt answer means for research (RFC 9309, section 2.3.1). */
export function robotsFromStatus(status: number, text: string): Robots {
  if (status >= 200 && status < 300) return parseRobots(text);
  if (status >= 400 && status < 500) return ALLOW_ALL;
  return UNREACHABLE;
}
