/**
 * `/offers/new` (F-033; T-043): describing what the workspace sells, by
 * hand or by their agent from the product page (AC-F033-2). Saved as
 * version 1, shared with the workspace; then its own screen opens.
 */
import { toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { ofw } from "../components/messages.ts";
import { bodyOf, EMPTY_DRAFT } from "../components/draft.ts";
import { OfferEditor } from "../components/offer-editor.tsx";
import { useOffersStyles } from "../../../styles/screens/offers.ts";
import { useOfferChanges } from "../queries.ts";

export const Route = createFileRoute("/offers/new/")({
  component: NewOfferScreen,
});

function NewOfferScreen() {
  useOffersStyles();
  const changes = useOfferChanges();
  const navigate = useNavigate();
  return (
    <div className="ce-app-page">
      <PageHeader
        back={<Link to={APP_ROUTES.offers}>{ofw("offers.back")}</Link>}
        title={ofw("offers.newTitle")}
        text={ofw("offers.newText")}
        actions={<AgentFill prompt={gt("for.offer")} />}
      />
      <OfferEditor
        initial={EMPTY_DRAFT}
        isNew
        saveLabel={ofw("offers.editor.create")}
        saving={changes.create.isPending}
        error={changes.create.error}
        onSave={(draft) => {
          changes.create.mutate(
            { body: bodyOf(draft) },
            {
              onSuccess: (offer) => {
                toast(ofw("offers.editor.created", { name: offer.name }));
                void navigate({ to: APP_ROUTES.offer, params: { id: offer.id } });
              },
            },
          );
        }}
      />
    </div>
  );
}
