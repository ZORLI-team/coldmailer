import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, CORE_ERRORS } from "../errors/index.ts";
import { consoleSink, createLogger, type LogLevel } from "./index.ts";

const NOW = Date.UTC(2026, 10, 15, 9, 30);
const CORRELATION = "cor_01JCZ0000000000000000000AB";

function capture() {
  const lines: { level: LogLevel; line: string }[] = [];
  const logger = createLogger({
    correlationId: CORRELATION,
    now: () => NOW,
    sink: (level, line) => lines.push({ level, line }),
  });
  const parsed = () => lines.map(({ line }) => JSON.parse(line) as Record<string, unknown>);
  return { logger, lines, parsed };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logger", () => {
  it("AC-F003-4 writes one JSON line per call with time, level, message and correlation id", () => {
    const { logger, lines, parsed } = capture();
    logger.info("mailbox synced", { mailboxId: "mbx_1", fetched: 12 });
    logger.warn("slow\nprovider");
    expect(lines).toHaveLength(2);
    for (const { line } of lines) expect(line).not.toContain("\n");
    expect(parsed()).toEqual([
      {
        time: "2026-11-15T09:30:00.000Z",
        level: "info",
        msg: "mailbox synced",
        correlationId: CORRELATION,
        mailboxId: "mbx_1",
        fetched: 12,
      },
      {
        time: "2026-11-15T09:30:00.000Z",
        level: "warn",
        msg: "slow\nprovider",
        correlationId: CORRELATION,
      },
    ]);
  });

  it("AC-F003-4 masks email addresses in messages and fields", () => {
    const { logger, lines } = capture();
    logger.info("reply from jane.doe@acme.com", {
      from: "Jane <jane.doe@acme.com>",
      to: ["bob@example.org"],
      nested: { cc: "ops@acme.co.uk" },
    });
    const line = lines[0]?.line ?? "";
    expect(line).not.toMatch(/jane\.doe|bob@|ops@/);
    expect(JSON.parse(line)).toMatchObject({
      msg: "reply from j***@acme.com",
      from: "Jane <j***@acme.com>",
      to: ["b***@example.org"],
      nested: { cc: "o***@acme.co.uk" },
    });
  });

  it("AC-F003-4 masks secrets by field name and by shape", () => {
    const { logger, lines } = capture();
    logger.error("token refresh failed", {
      accessToken: "ya29.A0ARrdaM-secret-value",
      refresh_token: "1//0gLongRefreshToken",
      headers: { authorization: "Bearer abc.def.ghi", cookie: "session=s3cr3t" },
      apiKey: "sk-live-0123456789abcdefghij",
      password: "hunter2",
      inputTokens: 512,
      detail: "upstream said: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl",
      orgToken: undefined,
    });
    const line = lines[0]?.line ?? "";
    for (const secret of ["ya29", "1//0g", "abc.def", "s3cr3t", "sk-live", "hunter2", "eyJ"])
      expect(line).not.toContain(secret);
    expect(JSON.parse(line)).toMatchObject({
      accessToken: "[redacted]",
      refresh_token: "[redacted]",
      headers: { authorization: "[redacted]", cookie: "[redacted]" },
      apiKey: "[redacted]",
      password: "[redacted]",
      inputTokens: 512,
      detail: "upstream said: Bearer [redacted]",
    });
  });

  it("AC-F003-4 logs errors without leaking their contents", () => {
    const { logger, parsed } = capture();
    const error = new AppError(CORE_ERRORS.unavailable, {
      details: { host: "smtp.acme.com", user: "jane@acme.com" },
      cause: new Error("login jane@acme.com failed"),
    });
    logger.error("send failed", { error });
    const [line] = parsed();
    expect(line?.["error"]).toMatchObject({
      name: "AppError",
      code: "dependency.unavailable",
      kind: "retryable",
      details: { host: "smtp.acme.com", user: "j***@acme.com" },
      cause: { name: "Error", message: "login j***@acme.com failed" },
    });
  });

  it("AC-F003-4 child loggers keep the correlation id and add fields", () => {
    const { logger, parsed } = capture();
    const child = logger.child({ workspaceId: "ws_1" }).child({ handler: "triage" });
    expect(child.correlationId).toBe(CORRELATION);
    child.info("handled", { correlationId: "cor_other", level: "nope" });
    expect(parsed()[0]).toMatchObject({
      correlationId: CORRELATION,
      level: "info",
      workspaceId: "ws_1",
      handler: "triage",
      field_correlationId: "cor_other",
      field_level: "nope",
    });
  });

  it("drops lines below the minimum level", () => {
    const lines: string[] = [];
    const logger = createLogger({
      correlationId: CORRELATION,
      level: "warn",
      sink: (_level, line) => lines.push(line),
    });
    logger.debug("a");
    logger.info("b");
    logger.warn("c");
    logger.error("d");
    expect(lines.map((line) => (JSON.parse(line) as { msg: string }).msg)).toEqual(["c", "d"]);
  });

  it("writes to the console method of each level by default", () => {
    const host = globalThis as unknown as { console: Record<LogLevel, (line: string) => void> };
    const info = vi.spyOn(host.console, "info").mockImplementation(() => undefined);
    const error = vi.spyOn(host.console, "error").mockImplementation(() => undefined);
    vi.spyOn(host.console, "debug").mockImplementation(() => undefined);
    const logger = createLogger({ correlationId: CORRELATION });
    logger.info("hello");
    logger.error("oops");
    expect(info).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    consoleSink("debug", "{}");
  });
});
