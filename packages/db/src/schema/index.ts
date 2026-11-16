/** The DB schema registry (docs/ARCHITECTURE.md): each feature adds `export * from "./<feature>.ts"`. */
export * from "./audit-log.ts";
export * from "./data-keys.ts";
export * from "./domains.ts";
export * from "./inbox.ts";
export * from "./dead-letters.ts";
export * from "./mailboxes.ts";
export * from "./messages.ts";
export * from "./models.ts";
export * from "./outbox-events.ts";
export * from "./ownership.ts";
export * from "./processed-events.ts";
export * from "./provider-apps.ts";
export * from "./settings.ts";
export * from "./suppression.ts";
export * from "./threads.ts";
export * from "./triage.ts";
export * from "./vault-entries.ts";
