/**
 * `@ce/core/logger`: structured logs, one JSON line per call, always with a
 * correlation id, with email addresses and secrets masked (AC-F003-4). The
 * only code allowed to write to the console (CL-CODE-06).
 */
import { maskField, maskText } from "../masking/index.ts";

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;

/** Receives each finished line. The default writes it to the console method of its level. */
export type LogSink = (level: LogLevel, line: string) => void;

export interface LoggerOptions {
  /** The `cor_` id of the request, event chain or job being logged. */
  correlationId: string;
  /** Lines below this level are dropped. Default `info`. */
  level?: LogLevel;
  /** Fields added to every line. */
  fields?: LogFields;
  sink?: LogSink;
  /** Milliseconds since the epoch. */
  now?: () => number;
}

export interface Logger {
  readonly correlationId: string;
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  /** A logger that adds `fields` to every line. */
  child(fields: LogFields): Logger;
}

const RANK: Readonly<Record<LogLevel, number>> = { debug: 0, info: 1, warn: 2, error: 3 };
const RESERVED = new Set(["time", "level", "msg", "correlationId"]);

type ConsoleMethod = (line: string) => void;
type ConsoleLike = Readonly<Record<LogLevel, ConsoleMethod>>;

export const consoleSink: LogSink = (level, line) => {
  const host = globalThis as unknown as { console: ConsoleLike };
  host.console[level](line);
};

/** One log line as JSON text. Exported for tests and for sinks that batch lines. */
export function formatLogLine(
  level: LogLevel,
  message: string,
  correlationId: string,
  time: number,
  fields: LogFields,
): string {
  const line: Record<string, unknown> = {
    time: new Date(time).toISOString(),
    level,
    msg: maskText(message),
    correlationId,
  };
  for (const [key, value] of Object.entries(fields)) {
    const name = RESERVED.has(key) ? `field_${key}` : key;
    line[name] = maskField(key, value);
  }
  return JSON.stringify(line);
}

export function createLogger(options: LoggerOptions): Logger {
  const minimum = RANK[options.level ?? "info"];
  const sink = options.sink ?? consoleSink;
  const now = options.now ?? (() => Date.now());
  const base = options.fields ?? {};

  const write = (level: LogLevel, message: string, fields: LogFields = {}): void => {
    if (RANK[level] < minimum) return;
    sink(
      level,
      formatLogLine(level, message, options.correlationId, now(), { ...base, ...fields }),
    );
  };

  return {
    correlationId: options.correlationId,
    debug: (message, fields) => {
      write("debug", message, fields);
    },
    info: (message, fields) => {
      write("info", message, fields);
    },
    warn: (message, fields) => {
      write("warn", message, fields);
    },
    error: (message, fields) => {
      write("error", message, fields);
    },
    child: (fields) => createLogger({ ...options, fields: { ...base, ...fields } }),
  };
}
