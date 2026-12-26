/**
 * Keeps the stored stages (CR-230) true. A read that counts or filters by
 * stage first works out the places that changed since the last one, so it
 * answers as things are now; after a large change (an import, a paused
 * campaign) it does a part, and the every-minute job the rest.
 */
import {
  PLACE_REFRESH_MARKS,
  PLACE_REFRESH_PARTS_PER_READ,
  PLACE_REFRESH_PARTS_PER_RUN,
  PLACE_REFRESH_WORKSPACES,
} from "@ce/core/constants";
import type { Database } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";

/** Before a read by stage; answers whether every place is up to date. */
export async function freshPlaces(db: Database, workspaceId: string): Promise<boolean> {
  return await db.refreshPlaces(workspaceId, {
    marks: PLACE_REFRESH_MARKS,
    parts: PLACE_REFRESH_PARTS_PER_READ,
  });
}

/** The every-minute job; answers how many workspaces it looked at. */
export async function refreshStalePlaces({ db }: EventRuntime): Promise<number> {
  const stale = await db.staleWorkspaces(PLACE_REFRESH_WORKSPACES);
  for (const workspaceId of stale)
    await db.refreshPlaces(workspaceId, {
      marks: PLACE_REFRESH_MARKS,
      parts: PLACE_REFRESH_PARTS_PER_RUN,
    });
  return stale.length;
}
