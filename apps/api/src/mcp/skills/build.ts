/**
 * Building the skills a person's agent may load (CR-181): one of each per
 * workspace they belong to, at `skill://<workspace>/<skill>/SKILL.md`, from
 * the workspace's settings now. A connection pinned to one workspace has only
 * that one's. With several workspaces the name ends in the workspace id's last
 * characters, as names in one list should differ.
 */
import { MCP_SKILL_WORKSPACES_MAX, SKILL_DESCRIPTION_MAX_CHARACTERS } from "@ce/core/constants";
import { AgentToolError } from "../../platform/buildbase/index.ts";
import { workspacesOf, type OutreachWorkspace } from "../tools/workspace-choice.ts";
import { requireSession, workspaceApi, type OutreachToolContext } from "../workspace-api.ts";
import { readProfile } from "./profile.ts";
import { WORKSPACE_SKILLS } from "./registry.ts";
import { frontmatterOf, frontmatterText } from "./text.ts";
import type { SkillFile, WorkspaceSkill } from "./types.ts";

const SKILL_FILE = "SKILL.md";
/** The end of a BuildBase id, which counts up, so two workspaces differ in it. */
const ID_END = /[0-9a-f]{6}$/;
const SKILL_URI = /^skill:\/\/([0-9a-f]{24})\/([a-z0-9-]+)\/([A-Za-z0-9_./-]+)$/;

export interface BuiltSkill {
  /** The skill's folder, `skill://<workspace>/<name>`. */
  readonly root: string;
  readonly frontmatter: { readonly name: string; readonly description: string };
  /** Every file, SKILL.md first. */
  readonly files: readonly SkillFile[];
}

/** An entry of `skills/list` and `skills/get` (MCP's Skills extension). */
export interface SkillEntry {
  uri: string;
  frontmatter: BuiltSkill["frontmatter"];
  resources: { uri: string; digest: string; size: number }[];
}

const suffixed = (skill: WorkspaceSkill, workspaceId: string) =>
  `${skill.name}-${ID_END.exec(workspaceId)?.[0] ?? workspaceId}`;

async function build(
  ctx: OutreachToolContext,
  workspace: OutreachWorkspace,
  wanted: readonly { skill: WorkspaceSkill; name: string }[],
): Promise<BuiltSkill[]> {
  const profile = await readProfile(workspaceApi(ctx, workspace.id));
  return wanted.map(({ skill, name }) => {
    const description = frontmatterText(
      skill.describe(profile, workspace.name),
      SKILL_DESCRIPTION_MAX_CHARACTERS,
    );
    const frontmatter = { name, description };
    const text = `${frontmatterOf(frontmatter)}\n${skill.body(profile, workspace.id)}`;
    return {
      root: `skill://${workspace.id}/${name}`,
      frontmatter,
      files: [{ path: SKILL_FILE, text }, ...skill.files(profile)],
    };
  });
}

/** The person's workspaces this connection may use. */
async function reachable(ctx: OutreachToolContext): Promise<OutreachWorkspace[]> {
  requireSession(ctx);
  const all = await workspacesOf(ctx);
  return ctx.workspaceId === undefined ? all : all.filter(({ id }) => id === ctx.workspaceId);
}

/** No such workspace here yet, or not the person's to read: it has no skills to list. */
const HAS_NONE: ReadonlySet<string> = new Set(["forbidden", "not_found"]);

/** Every skill of the person's workspaces, the first MCP_SKILL_WORKSPACES_MAX of them. */
export async function listSkills(ctx: OutreachToolContext): Promise<BuiltSkill[]> {
  const workspaces = await reachable(ctx);
  const several = workspaces.length > 1;
  const built = await Promise.all(
    workspaces.slice(0, MCP_SKILL_WORKSPACES_MAX).map(async (workspace) => {
      const wanted = WORKSPACE_SKILLS.map((skill) => ({
        skill,
        name: several ? suffixed(skill, workspace.id) : skill.name,
      }));
      try {
        return await build(ctx, workspace, wanted);
      } catch (error) {
        if (error instanceof AgentToolError && HAS_NONE.has(error.code)) return [];
        throw error;
      }
    }),
  );
  return built.flat();
}

/** The skill `uri` is a file of, and that file's path; null when there is none the person may load. */
export async function findSkill(
  ctx: OutreachToolContext,
  uri: string,
): Promise<{ skill: BuiltSkill; path: string } | null> {
  const [, workspaceId = "", name = "", path = ""] = SKILL_URI.exec(uri) ?? [];
  const skill = WORKSPACE_SKILLS.find(
    (each) => name === each.name || name === suffixed(each, workspaceId),
  );
  if (skill === undefined) return null;
  const workspace = (await reachable(ctx)).find(({ id }) => id === workspaceId);
  if (workspace === undefined) return null;
  const [built] = await build(ctx, workspace, [{ skill, name }]);
  return built === undefined ? null : { skill: built, path };
}

/** The skill whose SKILL.md is `uri`, or null. */
export async function getSkill(ctx: OutreachToolContext, uri: string): Promise<BuiltSkill | null> {
  const found = await findSkill(ctx, uri);
  return found?.path === SKILL_FILE ? found.skill : null;
}

/** The text of the skill file at `uri`. */
export async function readSkillFile(ctx: OutreachToolContext, uri: string): Promise<string> {
  const found = await findSkill(ctx, uri);
  const file = found?.skill.files.find(({ path }) => path === found.path);
  if (file === undefined)
    throw new AgentToolError("No such skill file; list the skills again.", { code: "not_found" });
  return file.text;
}

async function digestOf(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `sha256:${Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** The skill as a list entry: each file with the digest and size of its bytes. */
export async function entryOf({ root, frontmatter, files }: BuiltSkill): Promise<SkillEntry> {
  const resources = await Promise.all(
    files.map(async ({ path, text }) => {
      const bytes = new TextEncoder().encode(text);
      return { uri: `${root}/${path}`, digest: await digestOf(bytes), size: bytes.byteLength };
    }),
  );
  return { uri: `${root}/${SKILL_FILE}`, frontmatter, resources };
}
