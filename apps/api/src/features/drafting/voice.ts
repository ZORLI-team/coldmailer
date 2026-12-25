/**
 * The workspace's reply voice (CR-139): the tone guide and banned phrases
 * every reply draft follows, and the booking link a meeting reply offers.
 * Kept in the `reply_voice` settings section; drafting reads it through its
 * `voice` and `scheduling` sources, and the draft checker refuses a draft
 * that uses a banned phrase.
 */
import {
  BANNED_PHRASE_MAX_CHARACTERS,
  BANNED_PHRASES_MAX,
  BOOKING_LINK_MAX_CHARACTERS,
  REPLY_TONE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { eq, settings, type ScopedRepository } from "@ce/db";
import { z } from "zod";
import { defineSettingsSection } from "../../platform/settings/index.ts";
import type { SourceLoader } from "./context/sources.ts";

const blankToNull = (value: string) => (value === "" ? null : value);

const bookingLink = z
  .string()
  .trim()
  .max(BOOKING_LINK_MAX_CHARACTERS)
  .refine((value) => value === "" || (URL.canParse(value) && value.startsWith("https://")), {
    error: "an https:// address",
  })
  .transform(blankToNull)
  .nullable();

export const replyVoiceSection = defineSettingsSection({
  key: "reply_voice",
  scope: "workspace",
  description:
    "How reply drafts sound: a tone guide, phrases they must never use, and the booking link a meeting reply offers.",
  schema: z.strictObject({
    tone: z.string().trim().max(REPLY_TONE_MAX_CHARACTERS).transform(blankToNull).nullable(),
    bannedPhrases: z
      .array(z.string().trim().min(1).max(BANNED_PHRASE_MAX_CHARACTERS))
      .max(BANNED_PHRASES_MAX)
      .transform((list) => [...new Set(list)]),
    bookingLink,
  }),
  defaults: { tone: null, bannedPhrases: [], bookingLink: null },
});

type ReplyVoice = z.output<typeof replyVoiceSection.schema>;

export async function voiceOf(repository: ScopedRepository): Promise<ReplyVoice> {
  const [row] = await repository.select(settings, {
    where: eq(settings.section, replyVoiceSection.key),
    limit: 1,
  });
  const parsed = replyVoiceSection.schema.safeParse(row?.value);
  return parsed.success ? parsed.data : replyVoiceSection.defaults;
}

/** The tone guide and banned phrases, or null when the workspace set neither. */
export const voiceSource: SourceLoader<"voice"> = async ({ repository }) => {
  const { tone, bannedPhrases } = await voiceOf(repository);
  return tone === null && bannedPhrases.length === 0 ? null : { tone, bannedPhrases };
};

/** The booking link, or null when the workspace has none. */
export const schedulingSource: SourceLoader<"scheduling"> = async ({ repository }) => {
  const { bookingLink: link } = await voiceOf(repository);
  return link === null ? null : { bookingLink: link };
};
