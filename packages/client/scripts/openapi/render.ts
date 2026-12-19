/**
 * Renders the generated files of @ce/client from an OpenAPI 3.1 document:
 * `schemas.ts` (one type per component schema), `operations.ts` (the typed
 * operation map and the runtime table the client sends from), `hooks.ts`
 * (a React Query hook per operation) and `index.ts`. The text is unformatted;
 * generate-files.ts runs Prettier over it.
 */
import { readOperations, type Operation, type Parameter } from "./read-operations.ts";
import {
  docComment,
  isSchema,
  propertyKey,
  schemaToType,
  type JsonSchema,
  type TypeContext,
} from "./schema-to-type.ts";

export const REGENERATE = "pnpm --filter @ce/client generate";
const HEADER = `// Generated from apps/api/openapi.json by \`${REGENERATE}\`. Do not edit.\n`;
const IN_SCHEMAS: TypeContext = { refPrefix: "" };
const IN_OPERATIONS: TypeContext = { refPrefix: "Schemas." };

function renderSchemas(document: JsonSchema): string {
  const components = isSchema(document["components"]) ? document["components"] : {};
  const schemas = isSchema(components["schemas"]) ? components["schemas"] : {};
  const blocks = Object.entries(schemas).flatMap(([name, schema]) =>
    isSchema(schema)
      ? [
          `${docComment(schema["description"])}export type ${name} = ${schemaToType(schema, IN_SCHEMAS)};`,
        ]
      : [],
  );
  return `${HEADER}\n${blocks.join("\n\n")}\n`;
}

function parametersType(parameters: readonly Parameter[]): string {
  const members = parameters.map(
    (parameter) =>
      `${docComment(parameter.description)}${propertyKey(parameter.name)}${parameter.required ? "" : "?"}: ${schemaToType(parameter.schema, IN_OPERATIONS)};`,
  );
  return `{\n${members.join("\n")}\n}`;
}

function inputType(operation: Operation): string {
  const parts: string[] = [];
  if (operation.pathParams.length > 0) parts.push(`path: ${parametersType(operation.pathParams)};`);
  if (operation.queryParams.length > 0) {
    const required = operation.queryParams.some((parameter) => parameter.required);
    parts.push(`query${required ? "" : "?"}: ${parametersType(operation.queryParams)};`);
  }
  if (operation.headerParams.length > 0) {
    const required = operation.headerParams.some((parameter) => parameter.required);
    parts.push(`headers${required ? "" : "?"}: ${parametersType(operation.headerParams)};`);
  }
  if (operation.body !== null)
    parts.push(
      `body${operation.body.required ? "" : "?"}: ${schemaToType(operation.body.schema, IN_OPERATIONS)};`,
    );
  return parts.length === 0 ? "Record<string, never>" : `{\n${parts.join("\n")}\n}`;
}

/** Whether a caller must pass an input: a path, a required query parameter or a required body. */
export function inputRequired(operation: Operation): boolean {
  return (
    operation.pathParams.length > 0 ||
    operation.queryParams.some((parameter) => parameter.required) ||
    operation.headerParams.some((parameter) => parameter.required) ||
    operation.body?.required === true
  );
}

function describe(operation: Operation): string {
  const summary = typeof operation.summary === "string" ? operation.summary : operation.id;
  const access = operation.permission === "public" ? "public" : `needs \`${operation.permission}\``;
  const recent = operation.recentSignIn ? ", and a recent sign-in" : "";
  return `${summary}: \`${operation.method.toUpperCase()} ${operation.path}\`, ${access}${recent}.`;
}

const OPERATION_SPEC = `/** How the client sends an operation. */
export interface OperationSpec {
  readonly method: "GET" | "PUT" | "POST" | "PATCH" | "DELETE";
  /** The path with \`{name}\` placeholders for its path parameters. */
  readonly path: string;
  readonly pathParams: readonly string[];
  readonly queryParams: readonly string[];
  /** Headers the caller may set from \`input.headers\`. */
  readonly headerParams: readonly string[];
  /** Whether a JSON body is sent. */
  readonly body: boolean;
  readonly successStatus: number;
  /** \`public\` or the permission key the API checks. */
  readonly permission: string;
  readonly recentSignIn: boolean;
}`;

function renderOperations(operations: readonly Operation[]): string {
  const types = operations.map((operation) => {
    const output =
      operation.output === null ? "undefined" : schemaToType(operation.output, IN_OPERATIONS);
    const errors =
      operation.errorStatuses.length === 0 ? "never" : operation.errorStatuses.join(" | ");
    return `${docComment(describe(operation))}${operation.id}: {\ninput: ${inputType(operation)};\ninputRequired: ${String(inputRequired(operation))};\noutput: ${output};\nerrorStatus: ${errors};\n};`;
  });
  const specs = operations.map((operation) => {
    const spec = {
      method: operation.method.toUpperCase(),
      path: operation.path,
      pathParams: operation.pathParams.map((parameter) => parameter.name),
      queryParams: operation.queryParams.map((parameter) => parameter.name),
      headerParams: operation.headerParams.map((parameter) => parameter.name),
      body: operation.body !== null,
      successStatus: operation.successStatus,
      permission: operation.permission,
      recentSignIn: operation.recentSignIn,
    };
    return `${operation.id}: ${JSON.stringify(spec)},`;
  });
  return `${HEADER}import type * as Schemas from "./schemas.ts";

${OPERATION_SPEC}

/** Every operation of the API: what it takes, what it answers and its error statuses. */
export interface Operations {
${types.join("\n")}
}

export type OperationId = keyof Operations;

/** The runtime table the client sends from. */
export const operations = {
${specs.join("\n")}
} as const satisfies Record<OperationId, OperationSpec>;
`;
}

export function hookName(operationId: string): string {
  return `use${operationId.charAt(0).toUpperCase()}${operationId.slice(1)}`;
}

function renderHooks(operations: readonly Operation[]): string {
  const hooks = operations.map((operation) => {
    const factory = operation.method === "get" ? "createQueryHook" : "createMutationHook";
    return `${docComment(describe(operation))}export const ${hookName(operation.id)} = ${factory}("${operation.id}");`;
  });
  return `${HEADER}import { createMutationHook } from "../hooks/mutation-hook.ts";
import { createQueryHook } from "../hooks/query-hook.ts";

${hooks.join("\n\n")}
`;
}

const INDEX = `${HEADER}export type * as Schemas from "./schemas.ts";
export * from "./operations.ts";
export * from "./hooks.ts";
`;

/** The generated files by name, unformatted. */
export function renderClientFiles(document: JsonSchema): Record<string, string> {
  const operations = readOperations(document);
  return {
    "schemas.ts": renderSchemas(document),
    "operations.ts": renderOperations(operations),
    "hooks.ts": renderHooks(operations),
    "index.ts": INDEX,
  };
}
