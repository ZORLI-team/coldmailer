/**
 * Reads every operation of an OpenAPI 3.1 document into what the generator
 * needs: method, path, parameters by place, the JSON body, the success
 * answer and the error statuses.
 */
import { isSchema, type JsonSchema } from "./schema-to-type.ts";

export const HTTP_METHODS = ["get", "put", "post", "patch", "delete"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export interface Parameter {
  readonly name: string;
  readonly required: boolean;
  readonly schema: JsonSchema;
  readonly description: unknown;
}

export interface Operation {
  readonly id: string;
  readonly method: HttpMethod;
  readonly path: string;
  readonly summary: unknown;
  readonly permission: string;
  readonly recentSignIn: boolean;
  readonly pathParams: readonly Parameter[];
  readonly queryParams: readonly Parameter[];
  /** Headers the caller may set, such as `Idempotency-Key` on create routes. */
  readonly headerParams: readonly Parameter[];
  /** The JSON request body, or null when the operation takes none. */
  readonly body: { readonly required: boolean; readonly schema: JsonSchema } | null;
  readonly successStatus: number;
  /** The JSON success answer, or null when it has no body. */
  readonly output: JsonSchema | null;
  readonly errorStatuses: readonly number[];
}

const JSON_TYPE = "application/json";
const OPERATION_ID = /^[a-z][A-Za-z0-9]*$/;

function jsonSchemaOf(holder: unknown): JsonSchema | null {
  if (!isSchema(holder) || !isSchema(holder["content"])) return null;
  const json = holder["content"][JSON_TYPE];
  return isSchema(json) && isSchema(json["schema"]) ? json["schema"] : null;
}

function readParameters(operation: JsonSchema, place: string): Parameter[] {
  const list = Array.isArray(operation["parameters"]) ? operation["parameters"] : [];
  return list.filter(isSchema).flatMap((parameter) => {
    if (parameter["in"] !== place) return [];
    if (isSchema(parameter["$ref"])) throw new Error("Parameter $ref is not supported");
    return [
      {
        name: String(parameter["name"]),
        required: parameter["required"] === true,
        schema: isSchema(parameter["schema"]) ? parameter["schema"] : {},
        description: parameter["description"],
      },
    ];
  });
}

function readOperation(path: string, method: HttpMethod, operation: JsonSchema): Operation {
  const id = operation["operationId"];
  if (typeof id !== "string" || !OPERATION_ID.test(id))
    throw new Error(`${method.toUpperCase()} ${path} needs a camelCase operationId`);
  const responses = isSchema(operation["responses"]) ? operation["responses"] : {};
  const statuses = Object.keys(responses)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);
  const successStatus = statuses.find((status) => String(status).startsWith("2"));
  if (successStatus === undefined) throw new Error(`${id} has no success answer`);
  const body = jsonSchemaOf(operation["requestBody"]);
  const requestBody = operation["requestBody"];
  return {
    id,
    method,
    path,
    summary: operation["summary"],
    permission: String(operation["x-permission"]),
    recentSignIn: operation["x-recent-sign-in"] === true,
    pathParams: readParameters(operation, "path"),
    queryParams: readParameters(operation, "query"),
    headerParams: readParameters(operation, "header"),
    body:
      body === null
        ? null
        : { required: isSchema(requestBody) && requestBody["required"] === true, schema: body },
    successStatus,
    output: jsonSchemaOf(responses[String(successStatus)]),
    errorStatuses: statuses.filter((status) => !String(status).startsWith("2")),
  };
}

/** Every operation, sorted by id so the output does not depend on route order. */
export function readOperations(document: JsonSchema): Operation[] {
  const paths = isSchema(document["paths"]) ? document["paths"] : {};
  const operations = Object.entries(paths).flatMap(([path, item]) =>
    isSchema(item)
      ? HTTP_METHODS.flatMap((method) => {
          const operation = item[method];
          return isSchema(operation) ? [readOperation(path, method, operation)] : [];
        })
      : [],
  );
  const ids = new Set<string>();
  for (const operation of operations) {
    if (ids.has(operation.id)) throw new Error(`operationId ${operation.id} is used twice`);
    ids.add(operation.id);
  }
  // By code unit, so the order is the same on every machine whatever its language.
  return operations.sort((a, b) => (a.id < b.id ? -1 : 1));
}
