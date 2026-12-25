/**
 * What to look for (CR-195): a country, a kind of business found by what
 * people call it, and optionally a region and a town. A region's code says
 * little where we do not know its name, so its biggest towns stand beside it.
 */
import { SEARCH_QUERY_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Field, Input } from "@ce/ui";
import { Combobox } from "@ce/ui/patterns";
import { useState } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { formatCount, LOCALE } from "../../../../lib/format.ts";
import { useDirectoryCountry, type CompanySize, type Country, type Search } from "../queries.ts";
import { fcw } from "./messages.ts";

const NAMES = new Intl.DisplayNames(LOCALE, { type: "region" });
const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);

function regionLabel({ code, name, towns }: Country["regions"][number]): string {
  if (name !== null) return name;
  return towns.length === 0 ? code : fcw("find.regionName", { code, towns: towns.join(", ") });
}

export function SearchForm(props: {
  countries: readonly { code: string; companies: number }[];
  /** None when the list knows no company sizes. */
  sizes: readonly CompanySize[];
  onSearch: (search: Search) => void;
}) {
  const only = props.countries.length === 1 ? props.countries[0]?.code : undefined;
  const [country, setCountry] = useState(only ?? "");
  const [kind, setKind] = useState("");
  const [region, setRegion] = useState("");
  const [town, setTown] = useState("");
  const [size, setSize] = useState<Search["size"]>("");
  const details = useDirectoryCountry(country);
  const waiting = country === "" || details.data === undefined;
  return (
    <form
      className="ce-find__form"
      aria-label={fcw("find.form")}
      onSubmit={(event) => {
        event.preventDefault();
        if (country !== "" && kind !== "")
          props.onSearch({ country, kind, region, town: town.trim(), size });
      }}
    >
      <Field label={fcw("find.country")}>
        {(control) => (
          <Combobox
            {...control}
            options={props.countries
              .map(({ code, companies }) => ({
                value: code,
                label: NAMES.of(code) ?? code,
                detail: formatCount(companies),
              }))
              .sort(byLabel)}
            value={country}
            onValueChange={(next) => {
              setCountry(next);
              setKind("");
              setRegion("");
            }}
            placeholder={fcw("find.countryChoose")}
            searchLabel={fcw("find.countrySearch")}
            emptyText={fcw("find.countryNone")}
          />
        )}
      </Field>
      <Field label={fcw("find.kind")} hint={fcw("find.kindHint")}>
        {(control) => (
          <Combobox
            {...control}
            options={(details.data?.kinds ?? [])
              .map(({ key, label, keywords, companies }) => ({
                value: key,
                label,
                keywords,
                detail: formatCount(companies),
              }))
              .sort(byLabel)}
            value={kind}
            onValueChange={setKind}
            disabled={waiting}
            placeholder={fcw("find.kindChoose")}
            searchLabel={fcw("find.kindSearch")}
            emptyText={fcw("find.kindNone")}
          />
        )}
      </Field>
      <Field label={fcw("find.region")}>
        {(control) => (
          <Combobox
            {...control}
            options={(details.data?.regions ?? [])
              .map((each) => ({
                value: each.code,
                label: regionLabel(each),
                keywords: [each.code, ...each.towns],
                detail: formatCount(each.companies),
              }))
              .sort(byLabel)}
            value={region}
            onValueChange={setRegion}
            disabled={waiting}
            placeholder={fcw("find.regionAny")}
            clearLabel={fcw("find.regionAny")}
            searchLabel={fcw("find.regionSearch")}
            emptyText={fcw("find.regionNone")}
          />
        )}
      </Field>
      <Field label={fcw("find.town")} hint={fcw("find.townHint")}>
        <Input
          value={town}
          maxLength={SEARCH_QUERY_MAX_CHARACTERS}
          onChange={(event) => {
            setTown(event.target.value);
          }}
        />
      </Field>
      {props.sizes.length > 0 ? (
        <Field label={fcw("find.size")} hint={fcw("find.sizeHint")}>
          {(control) => (
            <Combobox
              {...control}
              options={props.sizes.map((each) => ({
                value: each,
                label: fcw("find.sizePeople", { size: each }),
              }))}
              value={size}
              onValueChange={(next) => {
                setSize(props.sizes.find((each) => each === next) ?? "");
              }}
              placeholder={fcw("find.sizeAny")}
              clearLabel={fcw("find.sizeAny")}
              searchLabel={fcw("find.sizeSearch")}
              emptyText={fcw("find.sizeNone")}
            />
          )}
        </Field>
      ) : null}
      <div className="ce-app-form__actions">
        <Button type="submit" variant="primary" disabled={country === "" || kind === ""}>
          {fcw("find.search")}
        </Button>
      </div>
      <ApiProblem area="companies" error={details.error} />
    </form>
  );
}
