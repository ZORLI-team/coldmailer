/**
 * "Find companies" on the import screen (F-036, AC-F036-3; CR-071, D-013):
 * searches a discovery provider the workspace turned on, with its own key,
 * marks the suggestions the workspace already has, and hands the picked
 * domains to the import's check as source `discovery`, so they are imported
 * like a domain list (suppressed and do-not-contact domains skipped). With
 * no provider on, it says where an admin turns one on; nothing outside is
 * called then.
 */
import {
  Button,
  CheckboxField,
  Field,
  Input,
  Notice,
  Skeleton,
  StatusChip,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState, type SyntheticEvent } from "react";
import { cow } from "../../components/messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useDiscoveryProviders, useDiscoverySearch, type Suggestion } from "./discovery-queries.ts";

export interface FindCompaniesProps {
  busy: boolean;
  /** Checks the picked domains, one per line, as an import from discovery. */
  onCheck: (domains: string) => void;
}

function labelOf(suggestion: Suggestion): string {
  return suggestion.name === null
    ? suggestion.domain
    : cow("companies.find.suggestion", { name: suggestion.name, domain: suggestion.domain });
}

function Suggestions({
  items,
  busy,
  onCheck,
}: {
  items: readonly Suggestion[];
  busy: boolean;
  onCheck: (domains: string) => void;
}) {
  const [picked, setPicked] = useState<readonly string[]>(() =>
    items.filter((item) => !item.inWorkspace).map((item) => item.domain),
  );
  if (items.length === 0) return <p className="ui-body">{cow("companies.find.none")}</p>;
  return (
    <fieldset className="ce-app-form">
      <legend className="ui-label">{cow("companies.find.results", { count: items.length })}</legend>
      {items.map((item) => (
        <span key={item.domain} className="ce-app-form__actions">
          <CheckboxField
            label={labelOf(item)}
            disabled={item.inWorkspace || busy}
            checked={!item.inWorkspace && picked.includes(item.domain)}
            onCheckedChange={(checked) => {
              const others = picked.filter((domain) => domain !== item.domain);
              setPicked(checked === true ? [...others, item.domain] : others);
            }}
          />
          {item.inWorkspace ? (
            <StatusChip quiet>{cow("companies.find.inWorkspace")}</StatusChip>
          ) : null}
        </span>
      ))}
      <div className="ce-app-form__actions">
        <Button
          disabled={busy || picked.length === 0}
          onClick={() => {
            onCheck(picked.join("\n"));
          }}
        >
          {cow("companies.find.check", { count: picked.length })}
        </Button>
      </div>
    </fieldset>
  );
}

export function FindCompanies({ busy, onCheck }: FindCompaniesProps) {
  const providers = useDiscoveryProviders();
  const search = useDiscoverySearch();
  const [query, setQuery] = useState("");

  let body;
  if (providers.isPending)
    body = <Skeleton shape="row" aria-label={cow("companies.find.loading")} />;
  else if (providers.isError) body = <ApiProblem area="companies" error={providers.error} />;
  else {
    const provider = providers.data.items.find((each) => each.ready);
    if (provider === undefined)
      body = (
        <Notice title={cow("companies.find.offTitle")} role="status">
          {cow("companies.find.offText")}{" "}
          <TextLink asChild>
            <Link to="/settings/discovery">{cow("companies.find.offLink")}</Link>
          </TextLink>
        </Notice>
      );
    else {
      const onSubmit = (event: SyntheticEvent) => {
        event.preventDefault();
        if (query.trim() === "") return;
        search.mutate({ path: { provider: provider.provider }, body: { query: query.trim() } });
      };
      body = (
        <>
          <form
            className="ce-app-form"
            aria-label={cow("companies.find.form", { name: provider.name })}
            onSubmit={onSubmit}
          >
            <Field label={cow("companies.find.query")} hint={cow("companies.find.queryHint")}>
              <Input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            </Field>
            <div className="ce-app-form__actions">
              <Button
                busy={search.isPending}
                type="submit"
                disabled={search.isPending || query.trim() === ""}
              >
                {cow("companies.find.search", { name: provider.name })}
              </Button>
            </div>
          </form>
          <ApiProblem area="companies" error={search.error} />
          {search.data === undefined ? null : (
            <Suggestions
              key={search.submittedAt}
              items={search.data.items}
              busy={busy}
              onCheck={onCheck}
            />
          )}
        </>
      );
    }
  }

  return (
    <section className="ce-import__step" aria-label={cow("companies.find.title")}>
      <h2 className="ui-title">{cow("companies.find.title")}</h2>
      <p className="ui-body">{cow("companies.find.text")}</p>
      {body}
    </section>
  );
}
