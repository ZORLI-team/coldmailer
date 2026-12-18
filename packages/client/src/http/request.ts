/**
 * Builds the fetch request for an operation from the generated table: path
 * parameters encoded into the path, query parameters in order (undefined and
 * null left out, lists repeated), the body as JSON, the session cookie sent
 * with every request (D-012), the correlation and workspace headers
 * (AC-F016-3), and the headers the operation lets a caller set, such as
 * `Idempotency-Key` on create routes (CR-123).
 */
import type { OperationSpec } from "../generated/operations.ts";
import { CORRELATION_HEADER, WORKSPACE_HEADER } from "./correlation.ts";

/** The character code of "/". */
const SLASH = 47;

type Scalar = string | number | boolean;

/** The loose shape every operation's input has; the generated types make it exact. */
export interface OperationInputShape {
  readonly path?: Readonly<Record<string, Scalar>>;
  readonly query?: Readonly<Record<string, Scalar | readonly Scalar[] | null | undefined>>;
  readonly headers?: Readonly<Record<string, string | undefined>>;
  readonly body?: unknown;
}

export interface RequestContext {
  readonly baseUrl: string;
  readonly correlationId: string;
  readonly workspaceId: string | null;
  readonly signal?: AbortSignal | undefined;
}

function fillPath(spec: OperationSpec, input: OperationInputShape): string {
  return spec.pathParams.reduce((path, name) => {
    const value = input.path?.[name];
    return path.replace(`{${name}}`, encodeURIComponent(String(value ?? "")));
  }, spec.path);
}

function queryString(spec: OperationSpec, input: OperationInputShape): string {
  const search = new URLSearchParams();
  for (const name of spec.queryParams) {
    const value = input.query?.[name];
    if (value === undefined || value === null) continue;
    const values: readonly Scalar[] = Array.isArray(value) ? value : [value as Scalar];
    for (const item of values) search.append(name, String(item));
  }
  const text = search.toString();
  return text === "" ? "" : `?${text}`;
}

export function buildRequest(
  spec: OperationSpec,
  input: OperationInputShape,
  context: RequestContext,
): { url: string; init: RequestInit } {
  const headers = new Headers({ Accept: "application/json" });
  headers.set(CORRELATION_HEADER, context.correlationId);
  if (context.workspaceId !== null) headers.set(WORKSPACE_HEADER, context.workspaceId);
  for (const name of spec.headerParams) {
    const value = input.headers?.[name];
    if (value !== undefined && value !== "") headers.set(name, value);
  }
  const init: RequestInit = { method: spec.method, headers, credentials: "include", mode: "cors" };
  if (spec.body && input.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(input.body);
  }
  if (context.signal !== undefined) init.signal = context.signal;
  const base = withoutTrailingSlashes(context.baseUrl);
  return { url: `${base}${fillPath(spec, input)}${queryString(spec, input)}`, init };
}

/** The URL without its trailing slashes, in linear time (a regex here can backtrack). */
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === SLASH) end -= 1;
  return url.slice(0, end);
}
