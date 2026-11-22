/**
 * `/offers/new` (F-033; T-043): describing what the workspace sells, by
 * hand or from the agent's draft of the product page (AC-F033-2). Saved as
 * version 1, shared with the workspace; then its own screen opens.
 */
import { toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { t } from "../../../messages/index.ts";
import { bodyOf, EMPTY_DRAFT } from "../components/draft.ts";
import { OfferEditor } from "../components/offer-editor.tsx";
import "../components/offers.css";
import { useOfferChanges } from "../queries.ts";

export const Route = createFileRoute("/offers/new/")({
  component: NewOfferScreen,
});

function NewOfferScreen() {
  const changes = useOfferChanges();
  const navigate = useNavigate();
  return (
    <div className="ce-app-page">
      <Link to="/offers" className="ui-small">
        {t("offers.back")}
      </Link>
      <div className="ce-offer__title">
        <h1 className="ui-display">{t("offers.newTitle")}</h1>
        <p className="ui-body">{t("offers.newText")}</p>
      </div>
      <OfferEditor
        initial={EMPTY_DRAFT}
        isNew
        saveLabel={t("offers.editor.create")}
        saving={changes.create.isPending}
        error={changes.create.error}
        agent={changes.draft}
        onSave={(draft) => {
          changes.create.mutate(
            { body: bodyOf(draft) },
            {
              onSuccess: (offer) => {
                toast(t("offers.editor.created", { name: offer.name }));
                void navigate({ to: "/offers/$id", params: { id: offer.id } });
              },
            },
          );
        }}
      />
    </div>
  );
}
