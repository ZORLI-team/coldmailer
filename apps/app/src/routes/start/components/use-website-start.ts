/**
 * The website start's data (CR-151): the offer drafted from a page, the
 * persona drafted from that offer, and the library's sequences; then saving
 * what the person checked, one after the other. A save that fails part way
 * keeps what it saved, so trying again makes no second copy.
 */
import { useDraftPersona } from "@ce/client";
import { useRef, useState } from "react";
import { useOfferChanges, type OfferInput } from "../../offers/queries.ts";
import { usePersonaChanges, type PersonaInput } from "../../personas/queries.ts";
import { useStartSequenceTemplate } from "../../sequences/components/template-picker/queries.ts";

export interface Checked {
  offer: OfferInput;
  persona: PersonaInput | null;
  /** The library sequence to start from, or null when there is none. */
  sequenceId: string | null;
}

export function useWebsiteStart() {
  const offers = useOfferChanges();
  const personas = usePersonaChanges();
  const draftPersona = useDraftPersona();
  const startSequence = useStartSequenceTemplate();
  const [page, setPage] = useState<string | null>(null);
  const [offer, setOffer] = useState<OfferInput | null>(null);
  const [persona, setPersona] = useState<PersonaInput | null>(null);
  const saved = useRef<{ offerId?: string; persona?: true; sequence?: true }>({});

  const askPersona = (from: OfferInput) => {
    draftPersona.mutate(
      {
        body: {
          offer: {
            name: from.name,
            oneLiner: from.oneLiner,
            valueProps: from.valueProps,
            proofPoints: from.proofPoints,
          },
        },
      },
      {
        onSuccess: (answer) => {
          setPersona(answer.persona);
        },
      },
    );
  };

  const read = (productUrl: string) => {
    // Another page is another offer: nothing saved from the last one stands for it.
    saved.current = {};
    setOffer(null);
    setPersona(null);
    draftPersona.reset();
    offers.draft.mutate(
      { body: { productUrl } },
      {
        onSuccess: (answer) => {
          setPage(answer.page.title ?? answer.page.url);
          setOffer(answer.offer);
          askPersona(answer.offer);
        },
      },
    );
  };

  /** Saves what is not saved yet; answers whether all of it is. */
  const save = async (checked: Checked): Promise<boolean> => {
    const done = saved.current;
    try {
      done.offerId ??= (await offers.create.mutateAsync({ body: checked.offer })).id;
      if (checked.persona !== null && done.persona === undefined) {
        await personas.create.mutateAsync({
          body: { ...checked.persona, offerId: done.offerId, scope: "shared" },
        });
        done.persona = true;
      }
      if (checked.sequenceId !== null && done.sequence === undefined) {
        await startSequence.mutateAsync({ path: { id: checked.sequenceId }, body: {} });
        done.sequence = true;
      }
      return true;
    } catch {
      // Each mutation keeps its own error, which the screen shows.
      return false;
    }
  };

  return {
    read,
    save,
    askPersona,
    page,
    offer,
    persona,
    readingOffer: offers.draft.isPending,
    readingPersona: draftPersona.isPending,
    saving: offers.create.isPending || personas.create.isPending || startSequence.isPending,
    errors: {
      read: offers.draft.error,
      persona: draftPersona.error,
      offer: offers.create.error,
      savePersona: personas.create.error,
      sequence: startSequence.error,
    },
  };
}
