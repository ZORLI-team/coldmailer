/**
 * What routes answer, said once for the API's document (CR-207): a JSON
 * answer, a JSON body, and the refusals every route shares. A refusal that
 * is a route's own is an `errorResponse` in that route.
 */
import type { Permission } from "../../registry.ts";
import { errorResponse } from "./error-schema.ts";

/** An answer in JSON: `200: jsonResponse("The company.", companySchema)`. */
export const jsonResponse = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});

/** A required JSON body: `request: { body: jsonBody(offerInputSchema) }`. */
export const jsonBody = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});

export const NOT_SIGNED_IN = errorResponse("Not signed in.");
export const INVALID_BODY = errorResponse("The body is not valid.");

/** The caller's role does not hold `permission`. */
export const missingPermission = (permission: Permission) =>
  errorResponse(`Missing the \`${permission}\` permission.`);

/** The two refusals of every route that needs a sign-in and `permission`. */
export const signInRefusals = (permission: Permission) => ({
  401: NOT_SIGNED_IN,
  403: missingPermission(permission),
});
