/**
 * What a search found (CR-195), a page at a time: a checkbox for each company
 * the workspace does not have, its website to look at, and where it is. What
 * is picked stays picked over the pages, and is added with one button.
 */
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import {
  Button,
  Checkbox,
  CheckboxField,
  EmptyState,
  Loading,
  Notice,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { useImportSteps } from "../../queries.ts";
import { useFoundPage, type Found, type Search } from "../queries.ts";
import { fcw } from "./messages.ts";

function FoundRow(props: { found: Found; picked: boolean; onPick: (picked: boolean) => void }) {
  const { domain, name, location, places, size, inWorkspace } = props.found;
  return (
    <TableRow>
      <TableCell>
        <Checkbox
          aria-label={fcw("find.pick", { name })}
          checked={props.picked}
          disabled={inWorkspace}
          onCheckedChange={(checked) => {
            props.onPick(checked === true);
          }}
        />
      </TableCell>
      <TableCell>
        {name}
        {size === null ? null : (
          <span className="ce-companies__secondary ui-small">
            {fcw("find.sizePeople", { size })}
          </span>
        )}
        <span className="ce-companies__secondary ui-small">
          <TextLink href={`https://${domain}`} external externalHint={t("link.newTab")}>
            {domain}
          </TextLink>
        </span>
        {inWorkspace ? <StatusChip quiet>{fcw("find.here")}</StatusChip> : null}
      </TableCell>
      <TableCell>
        {location}
        {places > 1 ? (
          <span className="ce-companies__secondary ui-small">
            {fcw("find.places", { count: places })}
          </span>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

/** One row a company: one of two kinds can come again on a later page (CR-222). */
const once = (items: readonly Found[]): Found[] => [
  ...new Map(items.map((each) => [each.domain, each])).values(),
];

/** The pages read so far, in order, and the way to the next one. */
function useFound(search: Search) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [before, setBefore] = useState<readonly Found[]>([]);
  const page = useFoundPage(search, cursor);
  const next = page.data?.nextCursor ?? null;
  return {
    items: once([...before, ...(page.data?.items ?? [])]),
    next,
    loading: page.isFetching,
    pending: page.isPending,
    error: page.error,
    more: () => {
      if (page.data === undefined || next === null) return;
      setBefore([...before, ...page.data.items]);
      setCursor(next);
    },
  };
}

export function Results({ search }: { search: Search }) {
  const found = useFound(search);
  const add = useImportSteps().run;
  const [picked, setPicked] = useState<ReadonlyMap<string, Found>>(new Map());
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const items = found.items.map((each) =>
    added.has(each.domain) ? { ...each, inWorkspace: true } : each,
  );
  const fresh = items.filter((each) => !each.inWorkspace);
  const all = fresh.length > 0 && fresh.every(({ domain }) => picked.has(domain));

  // A page with nothing on it is part of a long search: go on until something shows or it ends.
  const goOn = !found.loading && items.length === 0 && found.next !== null;
  useEffect(() => {
    if (goOn) found.more();
  });

  const pick = (which: readonly Found[], on: boolean) => {
    const next = new Map(picked);
    for (const each of which)
      if (on) next.set(each.domain, each);
      else next.delete(each.domain);
    setPicked(next);
  };
  const save = () => {
    const companies = [...picked.values()].map(({ domain, name, industry, location }) => ({
      ...{ domain, name, industry, location },
    }));
    add.mutate(
      { body: { source: "discovery", companies } },
      {
        onSuccess: (done) => {
          // One left out for another reason is not in the workspace, so it can be picked again.
          const left = new Set(
            done.skipped
              .filter(({ reason }) => reason !== "already_in_workspace")
              .map(({ row }) => companies[row - 1]?.domain),
          );
          const here = companies.map(({ domain }) => domain).filter((each) => !left.has(each));
          setAdded(new Set([...added, ...here]));
          setPicked(new Map());
        },
      },
    );
  };

  if (items.length === 0 && (found.loading || goOn))
    return <Loading shape="list" label={fcw("find.searching")} />;
  if (items.length === 0 && found.error !== null)
    return <ApiProblem area="companies" error={found.error} />;
  if (items.length === 0)
    return <EmptyState title={fcw("find.none")} text={fcw("find.noneText")} />;
  const over = picked.size > IMPORT_ROWS_MAX;
  return (
    <>
      <CheckboxField
        label={fcw("find.pickAll")}
        checked={all}
        disabled={fresh.length === 0}
        onCheckedChange={(checked) => {
          pick(fresh, checked === true);
        }}
      />
      <Table>
        <TableCaption>{fcw("find.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{fcw("find.column.pick")}</TableHead>
            <TableHead>{fcw("find.column.company")}</TableHead>
            <TableHead>{fcw("find.column.place")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((each) => (
            <FoundRow
              key={each.domain}
              found={each}
              picked={picked.has(each.domain)}
              onPick={(on) => {
                pick([each], on);
              }}
            />
          ))}
        </TableBody>
      </Table>
      <ApiProblem area="companies" error={found.error ?? add.error} />
      {add.data === undefined ? null : (
        <Notice title={fcw("find.added", { count: add.data.companiesAdded })} role="status">
          {fcw("find.addedText")}{" "}
          {add.data.skipped.length === 0
            ? null
            : fcw("find.addedSkipped", { count: add.data.skipped.length })}{" "}
          <TextLink asChild>
            <Link to={APP_ROUTES.companies}>{fcw("find.view")}</Link>
          </TextLink>
        </Notice>
      )}
      {over ? <p className="ui-small">{fcw("find.limit", { max: IMPORT_ROWS_MAX })}</p> : null}
      <div className="ce-app-form__actions">
        {found.next === null ? null : (
          <Button busy={found.loading} disabled={found.loading} onClick={found.more}>
            {fcw("find.more")}
          </Button>
        )}
        <Button
          variant="primary"
          busy={add.isPending}
          disabled={add.isPending || picked.size === 0 || over}
          onClick={save}
        >
          {picked.size === 0 ? fcw("find.addNone") : fcw("find.add", { count: picked.size })}
        </Button>
      </div>
    </>
  );
}
