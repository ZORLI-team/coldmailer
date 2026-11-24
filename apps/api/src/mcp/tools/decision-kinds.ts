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
 *   restarts email, or changes who may see or contact what.
 * - `never`: no tool at all: instance and deployment admin, outside
 *   services' webhooks, sign-in and sessions, and MCP's own routes.
 */
export interface RouteToolDecision {
  readonly access: "read" | "write";
  readonly tool?: undefined;
  /** The tool's name when the operationId's snake_case reads badly. */
  readonly name?: string;
  /** The app screen a write answers as `app_url`; `{param}` takes the path parameter. */
  readonly screen?: string;
  readonly destructive?: boolean;
  /** Reaches an outside service (a CRM, the domain's DNS host). */
  readonly openWorld?: boolean;
  /** Runs a model or research that costs credits in hosted mode. */
  readonly credits?: boolean;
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
  sends: "it starts or restarts email",
  review: "reviewing researched contacts is a person's",
  visibility: "it changes who may see or contact what",
  admin: "workspace admin settings are a person's",
  instance: "instance and deployment admin",
  inbound: "an outside service calls it",
  auth: "sign-in and sessions",
  setup: "first-run setup",
  mcp: "the MCP endpoint's own",
  browser: "a browser redirect or live connection, not an API call",
  data: "exporting or erasing workspace data stays a person's",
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

export const tool = (access: HandWrittenDecision["access"], name: string): HandWrittenDecision => ({
  access,
  tool: name,
});
