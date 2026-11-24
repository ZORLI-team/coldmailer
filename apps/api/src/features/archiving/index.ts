/**
 * Archiving offers, personas, sequences and companies (CR-123, FLOW-9): each
 * feature mounts `archiveRoutes(kind)` with its own routes, and its list
 * leaves archived items out unless `?archived=true`.
 */
export { setArchived, type ArchiveState } from "./archive.ts";
export { ARCHIVE_ERRORS } from "./errors.ts";
export { ARCHIVABLE_KINDS, type ArchivableKind } from "./kinds.ts";
export { archivedQuery, wantsArchived } from "./query.ts";
export { archiveRoutes, archiveStateSchema } from "./routes.ts";
