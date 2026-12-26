/**
 * The kinds of agent decision a route takes (CR-122; `decisions.ts` holds
 * every route's).
 *
 * - `read` / `write`: an MCP route tool is generated from the route's own
 *   schemas (`route-tools.ts`); it calls the route in-process as the person,
 *   so the route's guards, approval rules and audit apply unchanged.
 * - `tool(access, name)`: a hand-written tool already covers the route; no
 *   route tool is generated for it.
 * - `link`: the agent gets the app screen where a person does it
 *   (`get_app_link`): it takes a password, secret or key, starts or
 *   restarts email, or needs a fresh sign-in.
 * - `never`: no tool at all: instance and deployment admin, outside
 *   services' webhooks, sign-in and sessions, MCP's own routes, and
 *   exporting or erasing the workspace's data.
 *
 * Every other update is an agent's to make (CR-125, the owner's "allow
 * everything to be updated as a part of MCP tools").
 */

/** Routes that share one generated tool, each as an `action` of it (CR-125, MCP_TOOLS_MAX). */
export interface RouteGroup {
  /** The shared tool's name. */
  readonly name: string;
  readonly title: string;
  /** This route's action in the shared tool. */
  readonly action: string;
}

/** The tool's arguments as the agent sent them. */
export type ToolArgs = Readonly<Record<string, unknown>>;
export interface RouteToolDecision {
  readonly access: "read" | "write";
  readonly tool?: undefined;
  /** The tool's name when the operationId's snake_case reads badly. */
  readonly name?: string;
  /** The app screen a write answers as `app_url`; `{param}` takes the path parameter. */
  readonly screen?: string;
  readonly destructive?: boolean;
  /** Reaches an outside service (the domain's DNS host). */
  readonly openWorld?: boolean;
  /** Runs research that costs credits in hosted mode. */
  readonly credits?: boolean;
  /** What the tool says of its effect in place of "changes the workspace; sends no email" (CR-163). */
  readonly note?: string;
  /** Shares a tool with other routes as one of its actions. */
  readonly group?: RouteGroup;
  /**
   * Why this one call is a person's after all (a value that restarts
   * email), else undefined: the tool then answers the screen and changes
   * nothing.
   */
  readonly needsPerson?: (args: ToolArgs) => string | undefined;
}

export interface HandWrittenDecision {
  readonly access: "read" | "write" | "link";
  /** The hand-written tool in `index.ts` that calls this route. */
  readonly tool: string;
}

export interface LinkDecision {
  readonly access: "link";
  readonly tool?: undefined;
  /** The app screen where a person does it. */
  readonly screen: string;
  readonly why: string;
}

export interface NeverDecision {
  readonly access: "never";
  readonly tool?: undefined;
  readonly why: string;
}

export type AgentDecision = RouteToolDecision | HandWrittenDecision | LinkDecision | NeverDecision;

/** Why a route is a person's, in a few words each. */
export const WHY = Object.freeze({
  secret: "it takes a password, secret or key",
  keys: "the screen manages the workspace's keys and signing secrets",
  sends: "it starts or restarts email",
  group: "it changes what a person approved",
  removesSecret: "it removes a saved password, secret or key",
  limits: "it can loosen what stops a mailbox that bounces",
  fresh: "the API asks for a fresh sign-in, which only a person gives",
  instance: "instance and deployment admin",
  inbound: "an outside service calls it",
  auth: "sign-in and sessions",
  setup: "first-run setup",
  mcp: "the MCP endpoint's own",
  browser: "a browser redirect or live connection, not an API call",
  data: "exporting or erasing workspace data stays a person's",
  judges: "it judges, stops or restarts agents' own work, which stays a person's",
  writes: "the agent writes it itself, and saves it with the create tool",
  approves: "it decides who may approve replies, which stays a person's",
} as const);

export const read = (options: Omit<RouteToolDecision, "access"> = {}): RouteToolDecision => ({
  access: "read",
  ...options,
});

export const write = (
  screen: string,
  options: Omit<RouteToolDecision, "access" | "screen"> = {},
): RouteToolDecision => ({ access: "write", screen, ...options });

export const link = (screen: string, why: string): LinkDecision => ({
  access: "link",
  screen,
  why,
});

export const never = (why: string): NeverDecision => ({ access: "never", why });

/** A shared tool's action: `write(screen, { group: action(TRACKING, "add") })`. */
export const action = (group: Omit<RouteGroup, "action">, name: string): RouteGroup => ({
  ...group,
  action: name,
});

export const tool = (access: HandWrittenDecision["access"], name: string): HandWrittenDecision => ({
  access,
  tool: name,
});
