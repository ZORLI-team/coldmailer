/**
 * `@ce/adapters/mail/contract`: the MailboxAdapter interface, its boundary
 * schemas, the mail error codes and the shared MIME rendering. The contract
 * suite itself lives in `./test/` and is imported by contract tests only.
 */
export * from "./errors.ts";
export * from "./mime.ts";
export * from "./placement.ts";
export * from "./types.ts";
