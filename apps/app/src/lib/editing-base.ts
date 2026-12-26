/**
 * The version an editor works on (CR-226). A newer one that a teammate saves
 * takes its place only while nothing is typed; with typing to lose it waits,
 * and saving then answers that the version changed.
 */
import { useState } from "react";

export function useEditingBase<Item extends { readonly version: number }>(latest: Item) {
  const [unsaved, setUnsaved] = useState(false);
  const [base, setBase] = useState(latest);
  if (latest.version > base.version && !unsaved) setBase(latest);
  return { base, setBase, unsaved, setUnsaved };
}
