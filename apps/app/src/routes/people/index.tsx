/**
 * `/people` (CR-204): everyone the workspace may write to, each at one
 * stage, with why and when their next email goes. The stages are filters
 * with their counts, which add up to everybody, so nobody is out of sight:
 * who waits in the queue, who is in Review, who was left out and why.
 */
import { Button, EmptyState, Loading } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ListPage, ListToolbar } from "../../components/layout/list-page.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { NextPageButton } from "../../components/next-page-button.tsx";
import { usePeoplePages, usePlaceCounts } from "../../components/places/queries.ts";
import { StagePills } from "../../components/places/stage-pills.tsx";
import { everyone, PERSON_STAGES, personStage } from "../../components/places/stages.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { formatCount } from "../../lib/format.ts";
import { usePeopleStyles } from "../../styles/screens/people.ts";
import { pew } from "./components/messages.ts";
import { PeopleSearchBox } from "./components/people-search.tsx";
import { PeopleTable } from "./components/people-table.tsx";
import { parsePeopleSearch, type PeopleSearch } from "./components/search-params.ts";

export const Route = createFileRoute("/people/")({
  validateSearch: parsePeopleSearch,
  component: PeopleScreen,
});

function Nobody({ search }: { search: PeopleSearch }) {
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
  return <EmptyState title={pew("people.emptyTitle")} text={pew("people.emptyText")} />;
}

function People({ search, total }: { search: PeopleSearch; total: number | undefined }) {
  const pages = usePeoplePages(search);
  if (pages.isPending) return <Loading shape="list" label={pew("people.loading")} />;
  if (pages.data === undefined) return <ApiProblem area="companies" error={pages.error} />;
  const { items } = pages;
  if (items.length === 0) return <Nobody search={search} />;
  return (
    <>
      <PeopleTable people={items} />
      <NextPageButton pages={pages} area="companies">
        {pew("people.more")}
      </NextPageButton>
      {total === undefined || !pages.hasNextPage ? null : (
        <p className="ui-small">
          {pew("people.shown", { shown: formatCount(items.length), total: formatCount(total) })}
        </p>
      )}
    </>
  );
}

function PeopleScreen() {
  usePeopleStyles();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const counts = usePlaceCounts().data?.people;
  const go = (to: PeopleSearch) => void navigate({ to: APP_ROUTES.people, search: to });
  const { stage, q } = search;
  // A search has no count of its own.
  const total =
    counts === undefined || q !== undefined
      ? undefined
      : stage === undefined
        ? everyone(counts)
        : counts[stage];
  return (
    <ListPage>
      <PageHeader title={pew("people.title")} text={pew("people.text")} />
      <ListToolbar>
        {" "}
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
      </ListToolbar>
      <People search={search} total={total} />
    </ListPage>
  );
}
