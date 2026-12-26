/**
 * After a workspace switch the app starts again at Home: a page open on a
 * campaign, a thread or a persona names the old workspace's ids, which the
 * new one does not have, and any action there would send them (CR-139).
 * The first workspace chosen after sign-in is not a switch.
 */
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

export function useHomeOnWorkspaceSwitch(): void {
  const id = useSaaSWorkspaces().currentWorkspace?._id ?? null;
  const navigate = useNavigate();
  const previous = useRef(id);
  useEffect(() => {
    const before = previous.current;
    previous.current = id;
    if (before !== null && id !== null && before !== id)
      // Asked before the switch (lib/leaving.ts): the old workspace's page never stays open.
      void navigate({ to: "/", ignoreBlocker: true });
  }, [id, navigate]);
}
