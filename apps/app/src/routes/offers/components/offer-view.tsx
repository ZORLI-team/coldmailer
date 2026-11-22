/** An earlier version of an offer, read only (AC-F033-1). */
import type { ReactNode } from "react";
import { t } from "../../../messages/index.ts";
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
    return <p className="ui-body ce-offer__muted">{t("offers.view.none")}</p>;
  return (
    <ul className="ce-offer__lines">
      {values.map((value) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  );
}

export function OfferView({ offer }: { offer: Offer }) {
  return (
    <div className="ce-offer__view">
      <Part label={t("offers.editor.oneLiner")}>
        <p className="ui-body">{offer.oneLiner}</p>
      </Part>
      <Part label={t("offers.editor.productUrl")}>
        <p className="ui-body">{offer.productUrl ?? t("offers.view.none")}</p>
      </Part>
      <Part label={t("offers.valueProps.legend")}>
        <Lines values={offer.valueProps} />
      </Part>
      <Part label={t("offers.proofPoints.legend")}>
        <Lines values={offer.proofPoints} />
      </Part>
      <Part label={t("offers.editor.pricing")}>
        <p className="ui-body">
          {offer.pricing.text ?? t("offers.view.none")}{" "}
          {t(offer.pricing.published ? "offers.view.published" : "offers.view.notPublished")}
        </p>
      </Part>
    </div>
  );
}
