/**
 * Trying an own signal before it is saved (CR-180): the newest researched
 * companies it matches, each with the exact words found, so a word that is
 * there for the wrong reason shows.
 */
import { Button, Evidence, TextLink } from "@ce/ui";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { OwnSignalChanges } from "../../../../components/site-signals/own-queries.ts";
import { pew } from "../messages.ts";

export interface SignalTerms {
  readonly words: string[];
  readonly addresses: string[];
}

export function TrySignal(props: {
  terms: SignalTerms;
  ready: boolean;
  tryOut: OwnSignalChanges["tryOut"];
}) {
  const { terms, ready, tryOut } = props;
  // A result of other words than the ones typed now would mislead.
  const shown =
    JSON.stringify(tryOut.variables?.body) === JSON.stringify(terms) ? tryOut.data : undefined;
  return (
    <div className="ce-persona__try">
      <div>
        <Button
          type="button"
          busy={tryOut.isPending}
          disabled={!ready || tryOut.isPending}
          onClick={() => {
            tryOut.mutate({ body: terms });
          }}
        >
          {pew("personas.ownSignals.try")}
        </Button>
      </div>
      {tryOut.isError ? <ApiProblem area="siteSignals" error={tryOut.error} /> : null}
      <div role="status">
        {shown === undefined ? null : (
          <p className="ui-body">
            {shown.checked === 0
              ? pew("personas.ownSignals.triedNone")
              : pew("personas.ownSignals.tried", {
                  matches: shown.matches.length,
                  checked: shown.checked,
                })}
          </p>
        )}
      </div>
      {(shown?.matches ?? []).map((match, at) => (
        <Evidence
          key={match.companyId}
          number={at + 1}
          quote={match.quote}
          source={<TextLink href={match.sourceUrl}>{match.name}</TextLink>}
        />
      ))}
    </div>
  );
}
