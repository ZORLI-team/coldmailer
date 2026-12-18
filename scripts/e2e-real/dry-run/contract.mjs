// @ts-check
/**
 * The dry run's stand-in for staging answers only what apps/api/openapi.json
 * says the API answers: every request the harness sends and every answer
 * the stand-in gives is checked against the operation's schemas, so the
 * stand-in cannot drift from the real routes unnoticed. Covers the JSON
 * Schema keywords that file uses.
 */
import { readFileSync } from "node:fs";

/** @typedef {{ [key: string]: Schema | Schema[] | string[] | string | number | boolean | null | undefined }} Schema */

const OPENAPI_PATH = new URL("../../../apps/api/openapi.json", import.meta.url);

/** @returns {Schema} */
export function loadOpenApi() {
  return JSON.parse(readFileSync(OPENAPI_PATH, "utf8"));
}

/** @param {unknown} value */
function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

/**
 * @param {string} wanted
 * @param {string} actual
 */
const fits = (wanted, actual) => wanted === actual || (wanted === "number" && actual === "integer");

/**
 * Every way `value` breaks `schema`, as `$.path: problem` lines.
 * @param {Schema} doc
 * @param {Schema} schema
 * @param {unknown} value
 * @param {string} [at]
 * @returns {string[]}
 */
export function validate(doc, schema, value, at = "$") {
  if (typeof schema.$ref === "string") {
    const name = schema.$ref.replace("#/components/schemas/", "");
    return validate(doc, doc.components.schemas[name], value, at);
  }
  /** @type {string[]} */
  const problems = [];
  if (Array.isArray(schema.allOf))
    for (const part of schema.allOf) problems.push(...validate(doc, part, value, at));
  if (Array.isArray(schema.anyOf) || Array.isArray(schema.oneOf)) {
    const options = schema.anyOf ?? schema.oneOf;
    if (!options.some((/** @type {Schema} */ part) => validate(doc, part, value, at).length === 0))
      problems.push(`${at}: matches none of its ${options.length} shapes`);
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((/** @type {string} */ wanted) => fits(wanted, typeOf(value))))
      return [...problems, `${at}: is ${typeOf(value)}, not ${types.join(" or ")}`];
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value))
    problems.push(`${at}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`);
  if (typeof value === "string") {
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value))
      problems.push(`${at}: does not match ${schema.pattern}`);
    if (schema.minLength !== undefined && value.length < schema.minLength)
      problems.push(`${at}: too short`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      problems.push(`${at}: too long`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum)
      problems.push(`${at}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      problems.push(`${at}: above ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum)
      problems.push(`${at}: not above ${schema.exclusiveMinimum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      problems.push(`${at}: too few items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      problems.push(`${at}: too many items`);
    if (schema.items !== undefined)
      value.forEach((item, index) =>
        problems.push(...validate(doc, schema.items, item, `${at}[${index}]`)),
      );
  }
  if (typeOf(value) === "object") {
    const record = /** @type {Record<string, unknown>} */ (value);
    const properties = schema.properties ?? {};
    for (const name of schema.required ?? [])
      if (!(name in record)) problems.push(`${at}.${name}: is required`);
    for (const [name, item] of Object.entries(record)) {
      if (name in properties)
        problems.push(...validate(doc, properties[name], item, `${at}.${name}`));
      else if (schema.additionalProperties === false)
        problems.push(`${at}.${name}: is not allowed`);
      else if (typeof schema.additionalProperties === "object")
        problems.push(...validate(doc, schema.additionalProperties, item, `${at}.${name}`));
    }
  }
  return problems;
}

/**
 * The operation answering a method and a concrete path, with its path parameters.
 * @param {Schema} doc
 * @param {string} method
 * @param {string} path
 * @returns {{ operation: Schema, params: Record<string, string> } | null}
 */
export function findOperation(doc, method, path) {
  // Literal paths first: `/v1/drafts/waiting` before `/v1/drafts/{id}`.
  const templates = Object.entries(doc.paths).sort(
    ([a], [b]) => a.split("{").length - b.split("{").length,
  );
  for (const [template, item] of templates) {
    const operation = item[method.toLowerCase()];
    if (operation === undefined) continue;
    const names = [...template.matchAll(/\{([^}]+)\}/g)].map((match) => match[1] ?? "");
    const pattern = new RegExp(
      `^${template.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{[^}]+\\?\}/g, "([^/]+)")}$`,
    );
    const match = pattern.exec(path);
    if (match === null) continue;
    const params = Object.fromEntries(
      names.map((name, index) => [name, decodeURIComponent(match[index + 1] ?? "")]),
    );
    return { operation, params };
  }
  return null;
}

/**
 * Problems with a request: unknown operation, path and query parameters, body.
 * @param {Schema} doc
 * @param {{ method: string, path: string, query: URLSearchParams, body: unknown }} request
 */
export function checkRequest(doc, request) {
  const found = findOperation(doc, request.method, request.path);
  if (found === null)
    return {
      operation: null,
      params: {},
      problems: [`${request.method} ${request.path} is not an API route`],
    };
  const { operation, params } = found;
  /** @type {string[]} */
  const problems = [];
  for (const parameter of operation.parameters ?? []) {
    const value =
      parameter.in === "path" ? params[parameter.name] : request.query.get(parameter.name);
    if (value === null || value === undefined) {
      if (parameter.required === true)
        problems.push(`${parameter.in} ${parameter.name}: is required`);
      continue;
    }
    if (parameter.schema?.type === "string")
      problems.push(...validate(doc, parameter.schema, value, `${parameter.in}.${parameter.name}`));
  }
  const body = operation.requestBody?.content?.["application/json"]?.schema;
  if (body !== undefined) {
    if (request.body === undefined) {
      if (operation.requestBody.required === true) problems.push("body: is required");
    } else problems.push(...validate(doc, body, request.body, "body"));
  }
  return { operation, params, problems };
}

/**
 * Problems with an answer: a status the operation does not list, or a body that breaks its schema.
 * @param {Schema} doc
 * @param {Schema} operation
 * @param {number} status
 * @param {unknown} body
 */
export function checkResponse(doc, operation, status, body) {
  const answer = operation.responses?.[String(status)];
  if (answer === undefined) return [`${operation.operationId} does not answer ${status}`];
  const schema = answer.content?.["application/json"]?.schema;
  return schema === undefined
    ? []
    : validate(doc, schema, body, `${operation.operationId} ${status}`);
}
