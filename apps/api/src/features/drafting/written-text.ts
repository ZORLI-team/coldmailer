/**
 * Checking a reply a person's agent wrote (CR-139): an agent's text is not a
 * person's edit, so it is held to the code checks that do not need the
 * claims listed with the text (`writtenTextFailures`), against the same context a
 * draft for that message is built from. Answers the checks that failed.
 */
import type { Id } from "@ce/core/ids";
import type { ScopedRepository } from "@ce/db";
import type { BlobReader } from "../triage/read.ts";
import { failedChecks, writtenTextFailures } from "./check/checker.ts";
import { buildContext } from "./context/build.ts";
import type { DraftingSources } from "./context/sources.ts";
import type { DraftCheck } from "./events.ts";
import type { DraftBasis } from "./store.ts";

export interface WrittenTextDeps {
  readonly repository: ScopedRepository;
  readonly blobs: BlobReader;
  readonly workspaceId: Id<"ws">;
  readonly sources?: DraftingSources | undefined;
}

export async function checkWrittenText(
  deps: WrittenTextDeps,
  basis: DraftBasis,
  body: string,
): Promise<DraftCheck[]> {
  const built = await buildContext(
    { repository: deps.repository, blobs: deps.blobs, sources: deps.sources },
    { ...basis, workspaceId: deps.workspaceId },
  );
  return failedChecks(writtenTextFailures(body, built.context));
}
