/**
 * What the composer offers once a reply was sent (AC-F033-3): saving the
 * prospect's question and the reply that was approved for it as one of an
 * offer's approved answers, so later reply drafts can cite it. The
 * question starts as the one triage read in the reply, the answer as the
 * text that was sent; the person edits both and picks the offer when the
 * workspace has several. Nothing shows without an offer to save to.
 */
import { useAddApprovedAnswer } from "@ce/client";
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from "@ce/ui";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { iw } from "./messages.ts";
import { useThread, type Draft } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useEveryOffer } from "../../../lib/every-page.ts";

export interface SaveAnswerProps {
  draft: Draft;
  threadId: string;
}

export function SaveAnswer({ draft, threadId }: SaveAnswerProps) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  const offers = useEveryOffer(false, chosen);
  const thread = useThread(threadId);
  const queryClient = useQueryClient();
  const save = useAddApprovedAnswer({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getOffer"] }),
  });
  const maySave = useHolds(OFFERS_UPDATE) !== false;
  const [open, setOpen] = useState(false);
  const items = offers.data?.items ?? [];
  const preferred = items.find((offer) => offer.usedForDrafts) ?? items[0];
  const [offerId, setOfferId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  if (preferred === undefined || !maySave) return null;
  const target = items.find((offer) => offer.id === offerId) ?? preferred;
  const start = () => {
    setOfferId(preferred.id);
    setQuestion(thread.data?.triage?.questions[0] ?? "");
    setAnswer(draft.body ?? "");
    save.reset();
    setOpen(true);
  };
  const ready = question.trim() !== "" && answer.trim() !== "";
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready || save.isPending) return;
    save.mutate(
      {
        path: { id: target.id },
        body: { question: question.trim(), answer: answer.trim(), draftId: draft.id },
      },
      {
        onSuccess: () => {
          setOpen(false);
          toast(iw("inbox.answer.saved", { offer: target.name }));
        },
      },
    );
  };
  return (
    <>
      <div>
        <Button onClick={start}>{iw("inbox.answer.open")}</Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} aria-label={iw("inbox.answer.title")}>
            <DialogBody>
              <DialogTitle>{iw("inbox.answer.title")}</DialogTitle>
              <DialogDescription>{iw("inbox.answer.text")}</DialogDescription>
              {items.length > 1 ? (
                <Field label={iw("inbox.answer.offer")}>
                  {(control) => (
                    <Select value={target.id} onValueChange={setOfferId}>
                      <SelectTrigger {...control}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {items.map((offer) => (
                          <SelectItem key={offer.id} value={offer.id}>
                            {offer.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              ) : null}
              <Field label={iw("inbox.answer.question")}>
                <Textarea
                  rows={2}
                  value={question}
                  maxLength={OFFER_TEXT_MAX_CHARACTERS}
                  onChange={(event) => {
                    setQuestion(event.target.value);
                  }}
                />
              </Field>
              <Field label={iw("inbox.answer.answer")} hint={iw("inbox.answer.answerHint")}>
                <Textarea
                  rows={6}
                  value={answer}
                  maxLength={OFFER_TEXT_MAX_CHARACTERS}
                  onChange={(event) => {
                    setAnswer(event.target.value);
                  }}
                />
              </Field>
              <ApiProblem area="inbox" error={save.error} />
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" disabled={save.isPending}>
                  {t("app.cancel")}
                </Button>
              </DialogClose>
              <Button
                busy={save.isPending}
                type="submit"
                variant="primary"
                disabled={!ready || save.isPending}
              >
                {iw("inbox.answer.save", { offer: target.name })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
