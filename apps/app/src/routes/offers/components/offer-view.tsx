/** An earlier version of an offer, read only (AC-F033-1). */
import type { ReactNode } from "react";
import { useGoal } from "../../../components/goals/queries.ts";
import { ofw } from "./messages.ts";
import type { Offer } from "../queries.ts";

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ce-offer__part">
      <h3 className="ui-label">{label}</h3>
      {children}
    </div>
  );
}

function Lines({ values }: { values: readonly string[] }) {
  if (values.length === 0)
    return <p className="ui-body ce-offer__muted">{ofw("offers.view.none")}</p>;
  return (
    <ul className="ce-offer__lines">
      {values.map((value) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  );
}

export function OfferView({ offer }: { offer: Offer }) {
  const { goal } = useGoal(offer.goal);
  return (
    <div className="ce-offer__view">
      <Part label={ofw("offers.editor.oneLiner")}>
        <p className="ui-body">{offer.oneLiner}</p>
      </Part>
      <Part label={ofw("offers.editor.productUrl")}>
        <p className="ui-body">{offer.productUrl ?? ofw("offers.view.none")}</p>
      </Part>
      <Part label={ofw("offers.goal.label")}>
        <p className="ui-body">{goal?.name ?? offer.goal}</p>
      </Part>
      {offer.ask === null ? null : (
        <Part label={ofw("offers.ask.label")}>
          <p className="ui-body">{offer.ask}</p>
        </Part>
      )}
      <Part label={ofw("offers.valueProps.legend")}>
        <Lines values={offer.valueProps} />
      </Part>
      <Part label={ofw("offers.proofPoints.legend")}>
        <Lines values={offer.proofPoints} />
      </Part>
      {offer.inReturn.length === 0 ? null : (
        <Part label={ofw("offers.inReturn.legend")}>
          <Lines values={offer.inReturn} />
        </Part>
      )}
      <Part label={ofw("offers.notOffered.legend")}>
        <Lines values={offer.notOffered} />
      </Part>
      <Part label={ofw("offers.editor.pricing")}>
        <p className="ui-body">
          {offer.pricing.text ?? ofw("offers.view.none")}{" "}
          {ofw(offer.pricing.published ? "offers.view.published" : "offers.view.notPublished")}
        </p>
      </Part>
    </div>
  );
}
