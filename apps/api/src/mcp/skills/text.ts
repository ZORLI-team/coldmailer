/**
 * Writing a workspace's saved values into a skill (CR-181). People typed
 * them, or saved them from a web page's draft, so each goes in as one line:
 * a value can never start a heading, a list or a step of its own.
 */

/** `value` as one line of text. */
export function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** A `- Label: a; b; c` line, or nothing when there is no value. */
export function field(label: string, values: readonly string[]): string[] {
  const lines = values.map(oneLine).filter((value) => value !== "");
  return lines.length === 0 ? [] : [`- ${label}: ${lines.join("; ")}`];
}

/** A heading with its lines, or nothing when there are none. */
export function section(heading: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : ["", `## ${heading}`, "", ...lines];
}

/** YAML frontmatter a parser reads back as exactly `fields`; `---` must not appear in a value. */
export function frontmatterOf(fields: Readonly<Record<string, string>>): string {
  const lines = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return ["---", ...lines, "---", ""].join("\n");
}

/** A frontmatter value: one line, at most `max` characters, with no `---` and no `&name`, which hosts may take for YAML. */
export function frontmatterText(value: string, max: number): string {
  const line = oneLine(value)
    .replace(/-{3,}/g, "-")
    .replace(/(^|\s)&(?=\S)/g, "$1& ");
  // By code point, so a cut never leaves half an emoji.
  const points = Array.from(line);
  return points.length <= max ? line : `${points.slice(0, max - 1).join("")}…`;
}
