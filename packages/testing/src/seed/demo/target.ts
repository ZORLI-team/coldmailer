/**
 * Which workspace the demo goes into: the first workspace `seedDemo()` gives
 * the fake BuildBase that `pnpm dev` serves ("Founder workspace", owned by
 * founder@example.com). The fake's ids are deterministic, so seeding a fresh
 * fake here reads the same ids the running one has.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createFakeBuildBase } from "../../buildbase/index.ts";
import { seedDemo } from "../index.ts";
import type { DemoPerson } from "./types.ts";

export interface DemoTarget {
  /** The BuildBase workspace id (24 hex characters). */
  buildBaseWorkspaceId: string;
  /** The owner's BuildBase user id: who owns the seeded offer and persona. */
  ownerId: string;
  /** The owner, as the sender of the demo mail. */
  owner: DemoPerson;
}

export function demoTarget(): DemoTarget {
  const [founder] = seedDemo(createFakeBuildBase());
  // seedDemo() always makes the founder workspace first; its own tests say so.
  if (founder === undefined)
    throw new AppError(CORE_ERRORS.unexpected, { message: "seedDemo() made no workspace." });
  return {
    buildBaseWorkspaceId: founder.workspace._id,
    ownerId: founder.owner._id,
    owner: { name: founder.owner.name, email: founder.owner.email },
  };
}
