/**
 * The workspace's reply voice (CR-139), from the `reply_voice` settings
 * section: the tone guide and banned phrases every reply draft follows (the
 * draft checker holds a draft that uses one), and the booking link a meeting
 * reply offers. Members see it; Owners and Admins change it (settings.update).
 */
import { Button, Field, Input, Sheet, SheetClose, SheetContent, Textarea, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import {
  REPLY_VOICE_SECTION,
  useReplyVoice,
  useSaveReplyVoice,
  voiceOf,
  type ReplyVoice,
} from "../queries.ts";
import { rvw } from "./messages.ts";

const FORM_ID = "reply-voice-form";

interface Draft {
  tone: string;
  phrases: string;
  link: string;
}

function summaryOf(voice: ReplyVoice): string {
  const set = voice.tone !== null || voice.bannedPhrases.length > 0 || voice.bookingLink !== null;
  if (!set) return rvw("voice.off");
  const count = voice.bannedPhrases.length;
  return [
    rvw(voice.tone === null ? "voice.noTone" : "voice.tone"),
    count === 0 ? rvw("voice.noPhrases") : rvw("voice.phrases", { count }),
    rvw(voice.bookingLink === null ? "voice.noLink" : "voice.link"),
  ].join(" ");
}

function VoiceSheet(props: { voice: ReplyVoice; version: number; onClose: () => void }) {
  const save = useSaveReplyVoice();
  const [draft, setDraft] = useState<Draft>({
    tone: props.voice.tone ?? "",
    phrases: props.voice.bannedPhrases.join("\n"),
    link: props.voice.bookingLink ?? "",
  });
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const bannedPhrases = draft.phrases
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const value = { tone: draft.tone.trim(), bannedPhrases, bookingLink: draft.link.trim() };
    save.mutate(
      { path: { section: REPLY_VOICE_SECTION }, body: { value, version: props.version } },
      {
        onSuccess: () => {
          toast(rvw("voice.saved"));
          props.onClose();
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <SheetContent
        title={rvw("voice.dialogTitle")}
        description={rvw("voice.dialogText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button busy={save.isPending} type="submit" form={FORM_ID} variant="primary">
              {rvw("voice.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          <Field label={rvw("voice.toneLabel")} hint={rvw("voice.toneHint")}>
            <Textarea
              rows={3}
              value={draft.tone}
              onChange={(event) => {
                setDraft({ ...draft, tone: event.target.value });
              }}
            />
          </Field>
          <Field label={rvw("voice.phrasesLabel")} hint={rvw("voice.phrasesHint")}>
            <Textarea
              rows={4}
              value={draft.phrases}
              onChange={(event) => {
                setDraft({ ...draft, phrases: event.target.value });
              }}
            />
          </Field>
          <Field label={rvw("voice.linkLabel")} hint={rvw("voice.linkHint")}>
            <Input
              type="url"
              inputMode="url"
              spellCheck={false}
              value={draft.link}
              onChange={(event) => {
                setDraft({ ...draft, link: event.target.value });
              }}
            />
          </Field>
          <ApiProblem area="replyVoice" error={save.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function ReplyVoiceSettings() {
  const setting = useReplyVoice();
  const [editing, setEditing] = useState(false);
  const mayUpdate = useHolds(SETTINGS_UPDATE) !== false;
  const voice = setting.data === undefined ? null : voiceOf(setting.data.setting.value);
  const text = setting.isError
    ? rvw("voice.unavailable")
    : voice === null
      ? t("app.loading")
      : summaryOf(voice);
  return (
    <section className="ce-app-settings" aria-label={rvw("voice.heading")}>
      <h2 className="ui-title">{rvw("voice.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={rvw("voice.title")}
          text={text}
          action={
            mayUpdate ? (
              <Button
                disabled={voice === null}
                onClick={() => {
                  setEditing(true);
                }}
              >
                {rvw("voice.edit")}
              </Button>
            ) : null
          }
        />
      </ul>
      {editing && voice !== null && setting.data !== undefined ? (
        <VoiceSheet
          voice={voice}
          version={setting.data.setting.version}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </section>
  );
}
