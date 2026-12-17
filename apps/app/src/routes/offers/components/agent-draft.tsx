/**
 * The offer agent beside the editor (AC-F033-2, design/screens/Flows.dc.html
 * "Describe the offer: paste a URL"): a product address, and the agent's
 * draft from that page put into the form for the person to check and save.
 * Nothing is saved here.
 */
import { Button, Field, Input, Notice } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ofw } from "./messages.ts";
import type { OfferChanges, OfferInput } from "../queries.ts";
import { isProductAddress } from "./draft.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface AgentDraftProps {
  draft: OfferChanges["draft"];
  initialAddress: string;
  onDrafted: (content: OfferInput) => void;
}

export function AgentDraft({ draft, initialAddress, onDrafted }: AgentDraftProps) {
  const [address, setAddress] = useState(initialAddress);
  const [tried, setTried] = useState(false);
  const [read, setRead] = useState<string | null>(null);
  const invalid = tried && !isProductAddress(address);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (!isProductAddress(address) || draft.isPending) return;
    draft.mutate(
      { body: { productUrl: address.trim() } },
      {
        onSuccess: (answer) => {
          setRead(answer.page.title ?? answer.page.url);
          onDrafted(answer.offer);
        },
      },
    );
  };
  return (
    <form
      className="ce-offer__agent"
      aria-label={ofw("offers.agent.label")}
      onSubmit={submit}
      noValidate
    >
      <h2 className="ui-title">{ofw("offers.agent.heading")}</h2>
      <p className="ui-body">{ofw("offers.agent.text")}</p>
      <Field
        label={ofw("offers.agent.address")}
        hint={ofw("offers.agent.addressHint")}
        error={invalid ? ofw("offers.check.address") : undefined}
      >
        <Input
          type="url"
          inputMode="url"
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
          }}
        />
      </Field>
      <div>
        <Button busy={draft.isPending} type="submit" disabled={draft.isPending}>
          {ofw(draft.isPending ? "offers.agent.reading" : "offers.agent.action")}
        </Button>
      </div>
      {read === null || draft.isPending ? null : (
        <Notice tone="agent" title={ofw("offers.agent.doneTitle", { page: read })}>
          {ofw("offers.agent.doneText")}
        </Notice>
      )}
      <ApiProblem area="offers" error={draft.error} />
    </form>
  );
}
