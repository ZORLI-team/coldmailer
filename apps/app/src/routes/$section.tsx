/**
 * A section of the navigation whose screen is not built yet: it says so,
 * inside the shell, so every navigation entry and deep link works today.
 * When a feature adds its own route folder (src/routes/inbox/ for /inbox),
 * that route wins and this placeholder no longer shows for it.
 */
import { EmptyState } from "@ce/ui";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { PageHeader } from "../components/layout/page-header.tsx";
import { navEntry } from "../config/nav.ts";
import { t } from "../messages/index.ts";

export const Route = createFileRoute("/$section")({
  loader: ({ params }) => {
    const entry = navEntry(params.section);
    if (entry === undefined) notFound({ throw: true });
    return { label: entry?.label ?? null };
  },
  component: SectionPlaceholder,
});

function SectionPlaceholder() {
  const { label } = Route.useLoaderData();
  if (label === null) return null;
  const name = t(label);
  return (
    <div className="ce-app-page">
      <PageHeader title={name} />
      <EmptyState title={t("section.soonTitle", { name })} text={t("section.soonText")} />
    </div>
  );
}
