/**
 * An earlier version of a persona, read only (AC-F034-2): each part as it
 * was saved, with its why note (AC-F034-1).
 */
import type { ReactNode } from "react";
import { t, type MessageKey } from "../../../messages/index.ts";
import type { Persona } from "../queries.ts";
import { LINE_PARTS, SENIORITY, type LinePart } from "./draft.ts";

function Shown({
  legend,
  why,
  children,
}: {
  legend: MessageKey;
  why: string | null;
  children: ReactNode;
}) {
  return (
    <section className="ce-persona__part" aria-label={t(legend)}>
      <h2 className="ui-title">{t(legend)}</h2>
      {children}
      {why === null ? null : (
        <p className="ui-small ce-persona__why">{t("personas.view.why", { why })}</p>
      )}
    </section>
  );
}

function Values({ values }: { values: readonly string[] }) {
  if (values.length === 0)
    return <p className="ui-body ce-persona__muted">{t("personas.view.none")}</p>;
  return (
    <ul className="ce-persona__values">
      {values.map((value) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  );
}

function staffOf({ employeesMin: min, employeesMax: max }: Persona["companies"]): string {
  if (min !== null && max !== null) return t("personas.view.staffRange", { min, max });
  if (min !== null) return t("personas.view.staffFrom", { min });
  if (max !== null) return t("personas.view.staffUpTo", { max });
  return t("personas.view.anySize");
}

export function PersonaView({ persona }: { persona: Persona }) {
  const { companies, research } = persona;
  const lines = (part: LinePart) => (
    <Shown key={part} legend={`personas.${part}.legend`} why={persona[part].why}>
      <Values values={persona[part].values} />
    </Shown>
  );
  return (
    <div className="ce-persona__parts">
      {lines(LINE_PARTS[0])}
      <Shown legend="personas.seniority.legend" why={persona.seniority.why}>
        <Values values={persona.seniority.values.map((level) => t(SENIORITY[level]))} />
      </Shown>
      <Shown legend="personas.companies.legend" why={companies.why}>
        <Values values={companies.industries} />
        <p className="ui-body">{staffOf(companies)}</p>
        <Values values={companies.locations} />
      </Shown>
      {LINE_PARTS.slice(1).map(lines)}
      <Shown legend="personas.research.legend" why={research.why}>
        <Values values={research.pages} />
        <p className="ui-body">
          {t("personas.view.research", {
            pages: research.maxPages,
            score: research.fitThreshold,
          })}
        </p>
      </Shown>
    </div>
  );
}
