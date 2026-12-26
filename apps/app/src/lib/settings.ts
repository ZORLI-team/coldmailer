/** Saving a section of the workspace's settings, and reading them again after (CR-228). */
import { useUpdateSetting } from "@ce/client";
import { useRefresh } from "./refresh.ts";

export function useSaveSetting() {
  return useUpdateSetting({ onSuccess: useRefresh("getSetting") });
}
