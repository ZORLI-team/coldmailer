/**
 * An offer's approved answers (AC-F033-3): each question with the answer a
 * person approved for it, most saved from the inbox after a reply was sent.
 * Reply drafts may cite them. One is added here, or removed when it is no
 * longer true.
 */
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, EmptyState, Field, Input, Textarea, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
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
    </form>
  );
}

export function Answers({ offer, changes, readOnly }: AnswersProps) {
  return (
    <section className="ce-offer__answers" aria-labelledby="offer-answers">
      <h2 id="offer-answers" className="ui-title">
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
              {readOnly ? null : (
                <div>
                  <Button
                    variant="quiet"
                    disabled={changes.removeAnswer.isPending}
                    onClick={() => {
                      changes.removeAnswer.mutate(
                        { path: { id: offer.id, number: answer.number } },
                        { onSuccess: () => toast(ofw("offers.answers.removed")) },
                      );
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
      {readOnly ? null : <AddAnswer offer={offer} changes={changes} />}
      <ApiProblem area="offers" error={changes.addAnswer.error ?? changes.removeAnswer.error} />
    </section>
  );
}
