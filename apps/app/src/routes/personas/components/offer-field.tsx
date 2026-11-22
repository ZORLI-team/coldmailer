/** The offer a persona is for: one of the workspace's offers, or none. */
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { useOfferChoices } from "../queries.ts";

const NONE = "none";

export function OfferField({
  value,
  known,
  onChange,
}: {
  /** An `ofr_` id, or "" for none. */
  value: string;
  /** The saved offer, shown even before the workspace's offers load. */
  known: { id: string; name: string | null } | null;
  onChange: (offerId: string) => void;
}) {
  const offers = useOfferChoices();
  const choices = new Map<string, string>();
  if (known !== null) choices.set(known.id, known.name ?? t("personas.offerGone"));
  for (const offer of offers.data?.items ?? []) choices.set(offer.id, offer.name);
  return (
    <Field label={t("personas.editor.offer")} hint={t("personas.editor.offerHint")}>
      {(wiring) => (
        <Select
          value={value === "" ? NONE : value}
          onValueChange={(picked) => {
            onChange(picked === NONE ? "" : picked);
          }}
        >
          <SelectTrigger {...wiring} className="ce-persona__offer">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("personas.noOffer")}</SelectItem>
            {[...choices].map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}
