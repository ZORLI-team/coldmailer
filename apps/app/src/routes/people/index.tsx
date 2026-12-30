/**
 * `/people` (CR-204): everyone the workspace may write to, each at one
 * stage, with why and when their next email goes. The stages are filters
 * with their counts, which add up to everybody, so nobody is out of sight:
 * who waits in the queue, who is in Review, who was left out and why.
 */
import { Button, EmptyState, Loading } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useState } from "react";
import { AttributeFilter } from "../../components/attributes/attribute-filter.tsx";
import { ANY_ATTRIBUTE, type AttributeChoice } from "../../components/attributes/filter-choice.ts";
import { ListPage, ListToolbar } from "../../components/layout/list-page.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { NextPageButton } from "../../components/next-page-button.tsx";
import { usePeoplePages, usePlaceCounts } from "../../components/places/queries.ts";
import { StagePills } from "../../components/places/stage-pills.tsx";
import { everyone, PERSON_STAGES, personStage } from "../../components/places/stages.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { usePeopleStyles } from "../../styles/screens/people.ts";
import { pew } from "./components/messages.ts";
import { PeopleSearchBox } from "./components/people-search.tsx";
import { PeopleTable } from "./components/people-table.tsx";
import { parsePeopleSearch, type PeopleSearch } from "./components/search-params.ts";

export const Route = createFileRoute("/people/")({
  validateSearch: parsePeopleSearch,
  component: PeopleScreen,
});

function Nobody({ search, detailed }: { search: PeopleSearch; detailed: boolean }) {
  const all = (
    <Button asChild>
      <Link to={APP_ROUTES.people}>{pew("people.showAll")}</Link>
    </Button>
  );
  if (search.q !== undefined)
    return (
      <EmptyState
        title={pew("people.emptySearchTitle", { search: search.q })}
        text={pew("people.emptySearchText")}
        action={all}
      />
    );
  if (search.stage !== undefined)
    return (
      <EmptyState
        title={pew("people.emptyStageTitle")}
        text={pew("people.emptyStageText")}
        action={all}
      />
    );
  if (detailed)
    return (
      <EmptyState title={pew("people.emptyDetailTitle")} text={pew("people.emptyDetailText")} />
    );
  return <EmptyState title={pew("people.emptyTitle")} text={pew("people.emptyText")} />;
}

function People({
  search,
  saved,
  total,
}: {
  search: PeopleSearch;
  saved: AttributeChoice;
  total: number | undefined;
}) {
  const pages = usePeoplePages(search, saved);
  if (pages.isPending) return <Loading shape="list" label={pew("people.loading")} />;
  if (pages.data === undefined) return <ApiProblem area="companies" error={pages.error} />;
  const { items } = pages;
  if (items.length === 0) return <Nobody search={search} detailed={saved.attribute !== null} />;
  return (
    <PeopleTable
      people={items}
      pages={pages}
      end={
        <NextPageButton pages={pages} area="companies" total={total}>
          {pew("people.more")}
        </NextPageButton>
      }
    />
  );
}

function PeopleScreen() {
  usePeopleStyles();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const counts = usePlaceCounts().data?.people;
  const go = (to: PeopleSearch) => void navigate({ to: APP_ROUTES.people, search: to });
  const { stage, q } = search;
  const [saved, setSaved] = useState(ANY_ATTRIBUTE);
  // A search or a saved detail has no count of its own.
  const total =
    counts === undefined || q !== undefined || saved.attribute !== null
      ? undefined
      : stage === undefined
        ? everyone(counts)
        : counts[stage];
  return (
    <ListPage>
      <PageHeader title={pew("people.title")} text={pew("people.text")} />
      <ListToolbar>
        <StagePills
          label={pew("people.stages")}
          all={pew("people.all")}
          stages={PERSON_STAGES}
          nameOf={personStage}
          counts={counts}
          chosen={stage}
          onChoose={(chosen) => {
            go({ q, stage: chosen });
          }}
        />
        <PeopleSearchBox
          key={q ?? ""}
          search={q ?? ""}
          onSearch={(text) => {
            go({ stage, q: text === "" ? undefined : text });
          }}
        />
        <AttributeFilter target="contact" value={saved} onChange={setSaved} />
      </ListToolbar>
      <People search={search} saved={saved} total={total} />
    </ListPage>
  );
}
