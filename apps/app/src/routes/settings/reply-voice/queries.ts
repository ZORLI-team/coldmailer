/** The reply voice setting's data (CR-139): read and save the `reply_voice` workspace section. */
import { useGetSetting } from "@ce/client";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";
import { useSaveSetting } from "../../../lib/settings.ts";

/** The workspace settings section (`apps/api/src/features/drafting/voice.ts`). */
export const REPLY_VOICE_SECTION = "reply_voice";

export interface ReplyVoice {
  tone: string | null;
  bannedPhrases: string[];
  bookingLink: string | null;
}

export function voiceOf(value: Record<string, unknown>): ReplyVoice {
  const text = (key: string) => (typeof value[key] === "string" ? value[key] : null);
  const phrases = Array.isArray(value["bannedPhrases"]) ? value["bannedPhrases"] : [];
  return {
    tone: text("tone"),
    bannedPhrases: phrases.filter((phrase): phrase is string => typeof phrase === "string"),
    bookingLink: text("bookingLink"),
  };
}

export function useReplyVoice() {
  return useGetSetting(
    { path: { section: REPLY_VOICE_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useSaveReplyVoice() {
  return useSaveSetting();
}
