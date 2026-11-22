/**
 * What the persona screens share with the agent's chat: the fields as the
 * editor holds them now (sent with each message), and the agent's latest
 * draft, which the editor takes in when it arrives.
 */
import { useCallback, useRef, useState } from "react";
import { bodyOf, type PersonaDraft } from "../draft.ts";

export function usePersonaAgent(initial: PersonaDraft) {
  const current = useRef(initial);
  const [proposal, setProposal] = useState<PersonaDraft | null>(null);
  const onDraftChange = useCallback((draft: PersonaDraft) => {
    current.current = draft;
  }, []);
  const draftNow = useCallback(() => bodyOf(current.current), []);
  return { proposal, setProposal, onDraftChange, draftNow };
}
