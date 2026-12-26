import { describe, expect, it } from "vitest";
import {
  AppError,
  CORE_ERRORS,
  defineErrorCode,
  FAILURE_KINDS,
  failureKindOf,
  findErrorCode,
  hasCode,
  INVALID_ERROR_CODE,
  isAppError,
  isRetryable,
  listErrorCodes,
  toAppError,
} from "./index.ts";

const TEST_RETRYABLE = defineErrorCode("test.provider_timeout", {
  kind: "retryable",
  status: 503,
  description: "The provider timed out.",
});
const TEST_POISON = defineErrorCode("test.unreadable", {
  kind: "poison",
  status: 500,
  description: "Unreadable.",
});

describe("AppError", () => {
  it("AC-F003-2 carries kind, a stable code, a status and the code's message", () => {
    const error = new AppError(CORE_ERRORS.notFound);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AppError");
    expect(error.code).toBe("resource.not_found");
    expect(error.kind).toBe("permanent");
    expect(error.status).toBe(404);
    expect(error.message).toBe("Not found.");
    expect(error.details).toEqual({});
  });

  it("AC-F003-2 the kind is one of retryable, permanent and poison", () => {
    expect(FAILURE_KINDS).toEqual(["retryable", "permanent", "poison"]);
    for (const entry of listErrorCodes()) expect(FAILURE_KINDS).toContain(entry.kind);
    expect(new AppError(TEST_RETRYABLE).kind).toBe("retryable");
    expect(new AppError(TEST_POISON).kind).toBe("poison");
  });

  it("AC-F003-2 details are safe: secrets redacted, email addresses masked, frozen", () => {
    const error = new AppError(CORE_ERRORS.invalidInput, {
      details: {
        field: "to",
        recipient: "jane.doe@acme.com",
        accessToken: "ya29.a0AfH6SMBxyz",
        note: "sent with Bearer abc.def.ghi",
        attempts: 2,
        recipients: ["bob@example.org", null, 3],
      },
      message: "Could not reach jane.doe@acme.com",
      cause: new Error("raw cause"),
    });
    expect(error.details).toEqual({
      field: "to",
      recipient: "j***@acme.com",
      accessToken: "[redacted]",
      note: "sent with Bearer [redacted]",
      attempts: 2,
      recipients: ["b***@example.org", null, 3],
    });
    expect(Object.isFrozen(error.details)).toBe(true);
    expect(error.message).toBe("Could not reach j***@acme.com");
    expect(error.cause).toBeInstanceOf(Error);
  });

  it("AC-F003-2 serialises without cause or stack", () => {
    const error = new AppError(CORE_ERRORS.conflict, {
      details: { version: 3 },
      cause: new Error("secret internals"),
    });
    expect(JSON.parse(JSON.stringify(error))).toEqual({
      code: "resource.conflict",
      kind: "permanent",
      message: "This changed since you loaded it.",
      details: { version: 3 },
    });
  });
});

describe("isRetryable and failure kinds", () => {
  it("AC-F003-2 reads the kind from an AppError", () => {
    expect(isRetryable(new AppError(TEST_RETRYABLE))).toBe(true);
    expect(new AppError(TEST_RETRYABLE).retryable).toBe(true);
    expect(isRetryable(new AppError(CORE_ERRORS.forbidden))).toBe(false);
    expect(isRetryable(new AppError(TEST_POISON))).toBe(false);
    expect(failureKindOf(new AppError(TEST_POISON))).toBe("poison");
  });

  it("treats anything else as an unexpected, retryable failure", () => {
    const cause = new TypeError("fetch failed");
    const wrapped = toAppError(cause);
    expect(wrapped.code).toBe("internal.unexpected");
    expect(wrapped.cause).toBe(cause);
    expect(isRetryable("a thrown string")).toBe(true);
    expect(failureKindOf(undefined)).toBe("retryable");
    const original = new AppError(CORE_ERRORS.forbidden);
    expect(toAppError(original)).toBe(original);
    expect(isAppError(original)).toBe(true);
    expect(isAppError(cause)).toBe(false);
  });
});

describe("error code registry", () => {
  it("AC-F003-2 codes are stable dotted snake_case names, registered once", () => {
    for (const entry of listErrorCodes())
      expect(entry.code).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    expect(findErrorCode("resource.not_found")).toBe(CORE_ERRORS.notFound);
    expect(findErrorCode("test.provider_timeout")).toBe(TEST_RETRYABLE);
    expect(findErrorCode("nothing.here")).toBeUndefined();
  });

  it("CR-228 tells an error by its code, and nothing else by it", () => {
    const missing = new AppError(CORE_ERRORS.notFound);
    expect(hasCode(missing, CORE_ERRORS.notFound)).toBe(true);
    expect(hasCode(missing, CORE_ERRORS.conflict)).toBe(false);
    expect(hasCode(new Error("resource.not_found"), CORE_ERRORS.notFound)).toBe(false);
  });

  it("refuses a duplicate or malformed code", () => {
    const spec = { kind: "permanent", status: 400, description: "x" } as const;
    expect(() => defineErrorCode("resource.not_found", spec)).toThrow(AppError);
    expect(() => defineErrorCode("NotDotted", spec)).toThrow(AppError);
    expect(() => defineErrorCode("Bad Code", spec)).toThrow(
      expect.objectContaining({ code: INVALID_ERROR_CODE.code, details: { code: "Bad Code" } }),
    );
  });
});
