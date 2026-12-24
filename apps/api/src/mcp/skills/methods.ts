/**
 * MCP's Skills extension (SEP-2640) in front of BuildBase's agent stack,
 * which does not have it yet (CR-181): `skills/list`, `skills/get`, and the
 * capability in `server/discover`. The stack stays the only place a token, a
 * pinned workspace and the rate limit are checked: a skills method is handed
 * to it as the read of one private resource, made for that request alone, and
 * its answer is given the method's shape. The skills' files are ordinary
 * resources of the stack (`SKILL_FILES`).
 *
 * The extension needs protocol 2026-07-28, whose clients must name the method
 * in the `Mcp-Method` header, so no other request's body is read here.
 */
import {
  defineAgentResource,
  defineAgentResourceTemplate,
  type AgentResource,
} from "../../platform/buildbase/index.ts";
import type { OutreachContext } from "../workspace-api.ts";
import { entryOf, getSkill, listSkills, readSkillFile } from "./build.ts";

export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
const METHOD_HEADER = "Mcp-Method";
const NAME_HEADER = "Mcp-Name";
const DISCOVER = "server/discover";
const LIST = "skills/list";
const GET = "skills/get";
const READ = "resources/read";
/** The resource a skills method is read through; served only while one is answered. */
const ANSWER_URI = "skills-answer://result";
const INVALID_PARAMS = -32602;
const MARKDOWN = "text/markdown";

type Json = Record<string, unknown>;
type Serve = (request: Request, extra: readonly AgentResource[]) => Promise<Response>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const skillFiles = (uriTemplate: string, name: string, description: string) =>
  defineAgentResourceTemplate<OutreachContext>({
    uriTemplate,
    name,
    description,
    mimeType: MARKDOWN,
    read: (_params, uri, ctx) => readSkillFile(ctx, uri),
  });

/** The skills' files, for `resources/read`: SKILL.md, and one file per persona. */
export const SKILL_FILES = Object.freeze([
  skillFiles(
    "skill://{workspaceId}/{skill}/{file}",
    "workspace_skill",
    "A skill made from the workspace's current settings.",
  ),
  skillFiles(
    "skill://{workspaceId}/{skill}/personas/{file}",
    "workspace_skill_persona",
    "One persona's rules, read by a skill of the workspace.",
  ),
]);

/** What a skills method answers, as the text of its private resource. */
function answerResource(method: string, uri: unknown): AgentResource {
  return defineAgentResource<OutreachContext>({
    uri: ANSWER_URI,
    name: "skills_answer",
    mimeType: "application/json",
    read: async (ctx) => {
      if (method === LIST)
        return JSON.stringify({ skills: await Promise.all((await listSkills(ctx)).map(entryOf)) });
      const skill = typeof uri === "string" ? await getSkill(ctx, uri) : null;
      return JSON.stringify(skill === null ? {} : { skill: await entryOf(skill) });
    },
  });
}

/** The same HTTP answer with another JSON body. */
function withBody(response: Response, body: Json, status = response.status): Response {
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  return new Response(JSON.stringify(body), { status, headers });
}

async function jsonOf(message: Request | Response): Promise<Json | null> {
  const body: unknown = await message.json().catch(() => null);
  return isObject(body) ? body : null;
}

async function answerSkills(request: Request, method: string, serve: Serve): Promise<Response> {
  const body = await jsonOf(request.clone());
  // The header and the body disagree: the stack refuses that itself.
  if (body?.["method"] !== method) return serve(request, []);
  const params = isObject(body["params"]) ? body["params"] : {};
  const headers = new Headers(request.headers);
  headers.delete("Content-Length");
  headers.set(METHOD_HEADER, READ);
  headers.set(NAME_HEADER, ANSWER_URI);
  const read = new Request(request.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...body, method: READ, params: { ...params, uri: ANSWER_URI } }),
  });
  const response = await serve(read, [answerResource(method, params["uri"])]);
  const answer = await jsonOf(response.clone());
  const result = answer?.["result"];
  if (answer === null || !isObject(result) || !Array.isArray(result["contents"])) return response;
  const { contents, ...rest } = result;
  const [content] = contents as { text: string }[];
  const value = JSON.parse(content?.text ?? "{}") as Json;
  if (method === GET && value["skill"] === undefined)
    return withBody(response, {
      jsonrpc: "2.0",
      id: answer["id"] ?? null,
      error: { code: INVALID_PARAMS, message: "Unknown skill" },
    });
  return withBody(response, { ...answer, result: { ...rest, ...value } });
}

/** `server/discover` with the Skills extension among its capabilities. */
async function discover(request: Request, serve: Serve): Promise<Response> {
  const response = await serve(request, []);
  const answer = await jsonOf(response.clone());
  const result = answer?.["result"];
  if (answer === null || !isObject(result) || !isObject(result["capabilities"])) return response;
  const { capabilities } = result;
  const extensions = isObject(capabilities["extensions"]) ? capabilities["extensions"] : {};
  return withBody(response, {
    ...answer,
    result: {
      ...result,
      capabilities: { ...capabilities, extensions: { ...extensions, [SKILLS_EXTENSION]: {} } },
    },
  });
}

/** Answers an MCP POST through `serve`, the agent stack with `extra` resources. */
export function withSkills(request: Request, serve: Serve): Promise<Response> {
  const method = request.headers.get(METHOD_HEADER)?.trim();
  if (method === LIST || method === GET) return answerSkills(request, method, serve);
  if (method === DISCOVER) return discover(request, serve);
  return serve(request, []);
}
