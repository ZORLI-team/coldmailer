// T-048: robots.txt as research honours it (AC-F037-1, RFC 9309).
import { describe, expect, it } from "vitest";
import {
  parseRobots,
  RESEARCH_AGENT_TOKEN,
  RESEARCH_USER_AGENT,
  robotsFromStatus,
} from "./robots.ts";

describe("robots.txt", () => {
  it("AC-F037-1 follows the group for our token, else *, the longest rule winning and Allow winning a tie", () => {
    const robots = parseRobots(
      [
        "# a comment",
        "User-agent: *",
        "Disallow: /",
        "",
        `User-agent: ${RESEARCH_AGENT_TOKEN}`,
        "User-agent: other-bot",
        "Disallow: /private",
        "Allow: /private/press",
        "Disallow: /*.pdf$",
        "Allow: /same",
        "Disallow: /same",
      ].join("\n"),
    );
    expect(robots.allows("/")).toBe(true);
    expect(robots.allows("/careers")).toBe(true);
    expect(robots.allows("/private/team")).toBe(false);
    expect(robots.allows("/private/press/2026")).toBe(true);
    expect(robots.allows("/files/brand.pdf")).toBe(false);
    expect(robots.allows("/files/brand.pdf?v=2")).toBe(true);
    expect(robots.allows("/same")).toBe(true);
    expect(RESEARCH_USER_AGENT).toContain(RESEARCH_AGENT_TOKEN);
  });

  it("AC-F037-1 uses the * group when none names us; an empty Disallow allows everything", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /admin\n\nUser-agent: other\nDisallow: /");
    expect(robots.allows("/admin/login")).toBe(false);
    expect(robots.allows("/about")).toBe(true);
    expect(parseRobots("User-agent: *\nDisallow:").allows("/anything")).toBe(true);
    expect(parseRobots("").allows("/anything")).toBe(true);
  });

  it("AC-F037-1 a missing or refused robots.txt allows everything; one that cannot be read disallows everything", () => {
    expect(robotsFromStatus(404, "").allows("/")).toBe(true);
    expect(robotsFromStatus(403, "").allows("/")).toBe(true);
    expect(robotsFromStatus(500, "").allows("/")).toBe(false);
    expect(robotsFromStatus(200, "User-agent: *\nDisallow: /").allows("/")).toBe(false);
  });
});
