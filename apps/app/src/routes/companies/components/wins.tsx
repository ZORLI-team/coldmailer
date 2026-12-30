/**
 * What came of writing to a company (CR-255): each thing its people did of
 * what the workspace's goals ask for, with the page that shows it and when
 * an agent looks again. A person records one here, as agents do over MCP.
 */
import { Button, Loading, StatusChip, TextLink, toast, type StatusChipProps } from "@ce/ui";
import { useState } from "react";
import { THREADS_LABEL } from "@ce/core/permissions";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useAges } from "../../../lib/ages.ts";
import { formatDate } from "../../../lib/format.ts";
import { t } from "../../../messages/index.ts";
import { useWinChanges, useWins, type Company, type Win } from "../queries.ts";
import { cow } from "./messages.ts";
import { WinDialog } from "./win-dialog.tsx";

const TONES: Readonly<Record<Win["status"], StatusChipProps["tone"]>> = {
  waiting: "waiting",
  won: "positive",
  lost: "caution",
  undone: "neutral",
};

function WinRow({ win, company, onUndo }: { win: Win; company: Company; onUndo?: () => void }) {
  const { age } = useAges();
  const person = company.people.find(({ id }) => id === win.contactId);
  const who = win.contactId === null ? cow("wins.wholeCompany") : (person?.name ?? person?.email);
  const line = [win.goalName, who, win.wonAt === null ? null : age(win.wonAt)]
    .filter((part) => typeof part === "string")
    .join(" · ");
  return (
    <li className="ce-app-settings__row" aria-label={win.winName}>
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">
          {win.winName}{" "}
          {win.status === "undone" ? null : (
            <StatusChip tone={TONES[win.status]}>{cow(`wins.status.${win.status}`)}</StatusChip>
          )}
        </span>
        <span className="ui-small">{line}</span>
        {win.link === null ? null : (
          <span className="ui-small">
            <TextLink href={win.link} external externalHint={t("link.newTab")}>
              {win.link}
            </TextLink>
          </span>
        )}
        {win.note === null ? null : <span className="ui-small">{win.note}</span>}
        {win.nextCheckAt === null ? null : (
          <span className="ui-small">
            {cow("wins.nextCheck", { when: formatDate(win.nextCheckAt) })}
          </span>
        )}
      </span>
      {onUndo === undefined ? null : (
        <Button
          size="sm"
          variant="quiet"
          aria-label={cow("wins.undoOne", { win: win.winName })}
          onClick={onUndo}
        >
          {cow("wins.undo")}
        </Button>
      )}
    </li>
  );
}

export function Wins({ company }: { company: Company }) {
  const wins = useWins(company.id);
  const { undo } = useWinChanges();
  const mayRecord = useHolds(THREADS_LABEL) === true;
  const [adding, setAdding] = useState(false);
  let body;
  if (wins.isPending) body = <Loading shape="row" label={cow("wins.loading")} />;
  else if (wins.isLoadingError) body = <ApiProblem area="companies" error={wins.error} />;
  else if (wins.data.items.length === 0) body = <p className="ui-body">{cow("wins.empty")}</p>;
  else
    body = (
      <ul className="ce-app-settings__list" aria-label={cow("wins.list")}>
        {wins.data.items.map((win) => (
          <WinRow
            key={win.id}
            win={win}
            company={company}
            {...(mayRecord
              ? {
                  onUndo: () => {
                    undo.mutate(
                      { path: { winId: win.id } },
                      {
                        onSuccess: () => {
                          toast(cow("wins.undone", { win: win.winName }));
                        },
                      },
                    );
                  },
                }
              : {})}
          />
        ))}
      </ul>
    );
  return (
    <>
      <h2 className="ui-heading">{cow("wins.title")}</h2>
      <p className="ce-companies__secondary ui-small">{cow("wins.text")}</p>
      {body}
      <ApiProblem area="companies" title={cow("wins.failed")} error={undo.error} />
      {mayRecord ? (
        <div>
          <Button
            onClick={() => {
              setAdding(true);
            }}
          >
            {cow("wins.record")}
          </Button>
        </div>
      ) : null}
      {adding ? (
        <WinDialog
          company={company}
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </>
  );
}
