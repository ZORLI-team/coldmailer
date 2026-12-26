/**
 * An offer's approved answers (AC-F033-3): each question with the answer a
 * person approved for it, most saved from the inbox after a reply was sent.
 * Reply drafts may cite them. One is added here, or removed when it is no
 * longer true.
 */
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, EmptyState, Field, Input, Textarea, toast } from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { useHolds } from "../../../lib/access.ts";
import { ofw } from "./messages.ts";
import type { Offer, OfferChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface AnswersProps {
  offer: Offer;
  changes: OfferChanges;
  /** Earlier versions are read only. */
  readOnly: boolean;
}

function AddAnswer({ offer, changes }: { offer: Offer; changes: OfferChanges }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const ready = question.trim() !== "" && answer.trim() !== "";
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready) return;
    changes.addAnswer.mutate(
      {
        path: { id: offer.id },
        body: { question: question.trim(), answer: answer.trim(), draftId: null },
      },
      {
        onSuccess: () => {
          setQuestion("");
          setAnswer("");
          toast(ofw("offers.answers.added"));
        },
      },
    );
  };
  return (
    <form
      className="ce-offer__answer-form"
      aria-label={ofw("offers.answers.addLabel")}
      onSubmit={submit}
    >
      <Field label={ofw("offers.answers.question")}>
        <Input
          value={question}
          maxLength={OFFER_TEXT_MAX_CHARACTERS}
          onChange={(event) => {
            setQuestion(event.target.value);
          }}
        />
      </Field>
      <Field label={ofw("offers.answers.answer")}>
        <Textarea
          rows={3}
          value={answer}
          maxLength={OFFER_TEXT_MAX_CHARACTERS}
          onChange={(event) => {
            setAnswer(event.target.value);
          }}
        />
      </Field>
      <div>
        <Button
          busy={changes.addAnswer.isPending}
          type="submit"
          variant="add"
          disabled={!ready || changes.addAnswer.isPending}
        >
          {ofw("offers.answers.add")}
        </Button>
      </div>
      <ApiProblem area="offers" error={changes.addAnswer.error} />
    </form>
  );
}

export function Answers({ offer, changes, readOnly }: AnswersProps) {
  const headingId = useId();
  const may = useHolds(OFFERS_UPDATE) !== false && !readOnly;
  // Nothing brings an answer back, so removing one asks first (CR-226).
  const [removing, setRemoving] = useState<Offer["answers"][number] | null>(null);
  return (
    <section className="ce-offer__answers" aria-labelledby={headingId}>
      <h2 id={headingId} className="ui-title">
        {ofw("offers.answers.heading")}
      </h2>
      <p className="ui-body">{ofw("offers.answers.text")}</p>
      {offer.answers.length === 0 ? (
        <EmptyState
          title={ofw("offers.answers.emptyTitle")}
          text={ofw("offers.answers.emptyText")}
        />
      ) : (
        <ul className="ce-offer__answer-list">
          {offer.answers.map((answer) => (
            <li key={answer.number} className="ce-offer__answer">
              <p className="ui-label">{answer.question}</p>
              <p className="ui-body">{answer.answer}</p>
              <p className="ui-small ce-offer__muted">
                {answer.draftId === null
                  ? ofw("offers.answers.written")
                  : ofw("offers.answers.fromInbox")}
              </p>
              {!may ? null : (
                <div>
                  <Button
                    variant="quiet"
                    onClick={() => {
                      changes.removeAnswer.reset();
                      setRemoving(answer);
                    }}
                  >
                    {ofw("offers.answers.remove")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {may ? <AddAnswer offer={offer} changes={changes} /> : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={ofw("offers.answers.removeTitle")}
        text={ofw("offers.answers.removeText", { question: removing?.question ?? "" })}
        confirmLabel={ofw("offers.answers.remove")}
        caution
        busy={changes.removeAnswer.isPending}
        problem={<ApiProblem area="offers" error={changes.removeAnswer.error} />}
        onConfirm={() => {
          if (removing === null) return;
          changes.removeAnswer.mutate(
            { path: { id: offer.id, number: removing.number } },
            {
              onSuccess: () => {
                setRemoving(null);
                toast(ofw("offers.answers.removed"));
              },
            },
          );
        }}
      />
    </section>
  );
}
