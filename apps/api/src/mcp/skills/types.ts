/** What a workspace skill is (CR-181): text made from the workspace's profile, and nothing else. */
import type { WorkspaceProfile } from "./profile.ts";

/** One file of a skill, by its path in the skill's folder. */
export interface SkillFile {
  readonly path: string;
  readonly text: string;
}

/**
 * A skill made from a workspace's settings. Each part must give the same text
 * for the same profile (no dates, no random ids): a host checks the digest it
 * was told against the file it reads next.
 */
export interface WorkspaceSkill {
  /** Lowercase letters and hyphens: the skill's folder, and its name to a host. */
  readonly name: string;
  readonly title: string;
  /** When to use it, which is all an agent sees before loading it. */
  describe(profile: WorkspaceProfile, workspaceName: string): string;
  /** SKILL.md below its frontmatter; `workspaceId` is null when the caller has chosen already. */
  body(profile: WorkspaceProfile, workspaceId: string | null): string;
  /** Its other files, which the body names by path. */
  files(profile: WorkspaceProfile): readonly SkillFile[];
}
