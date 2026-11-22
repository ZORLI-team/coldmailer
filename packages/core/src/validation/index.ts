/**
 * `@ce/core/validation`: zod helpers for boundaries (CL-CODE-04). A failed
 * parse becomes an AppError whose details name the failing paths and issue
 * codes, never the input values.
 */
import type { z } from "zod";
import { AppError } from "../errors/app-error.ts";
import { CORE_ERRORS } from "../errors/core-codes.ts";
import type { ErrorCode } from "../errors/types.ts";

export interface ParseOptions {
  /** The code to throw. Default `validation.invalid_input`; queue consumers pass `event.malformed_message`. */
  error?: ErrorCode;
  /** What was being read, for the error details: "request body", "gmail history". */
  source?: string;
}

/** `path.to.field: issue_code` for each issue, without the offending values. */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.map(String).join(".");
    return `${path === "" ? "(root)" : path}: ${issue.code}`;
  });
}

/** Parses `input` with `schema`, or throws an AppError (permanent by default). */
export function parseWith<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  options: ParseOptions = {},
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError(options.error ?? CORE_ERRORS.invalidInput, {
    details: { source: options.source ?? null, issues: describeIssues(result.error) },
    cause: result.error,
  });
}

/** Like `parseWith`, for async refinements and transforms. */
export async function parseWithAsync<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  options: ParseOptions = {},
): Promise<z.output<Schema>> {
  const result = await schema.safeParseAsync(input);
  if (result.success) return result.data;
  throw new AppError(options.error ?? CORE_ERRORS.invalidInput, {
    details: { source: options.source ?? null, issues: describeIssues(result.error) },
    cause: result.error,
  });
}
