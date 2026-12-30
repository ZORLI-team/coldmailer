/**
 * An earlier version of a persona, read only (AC-F034-2): each part as it
 * was saved, with its why note (AC-F034-1).
 */
import type { ReactNode } from "react";
import { useSignalLabel } from "../../../components/site-signals/own-queries.ts";
import { pew, type PersonasWord } from "./messages.ts";
import type { Persona } from "../queries.ts";
import { LINE_PARTS, SENIORITY, type LinePart } from "./draft.ts";

function Shown({
  legend,
  why,
  children,
}: {
  legend: PersonasWord;
  why: string | null;
  children: ReactNode;
}) {
  return (
    <section className="ce-persona__part" aria-label={pew(legend)}>
      <h2 className="ui-title">{pew(legend)}</h2>
      {children}
      {why === null ? null : (
        <p className="ui-small ce-persona__why">{pew("personas.view.why", { why })}</p>
      )}
    </section>
  );
}

function Values({ values }: { values: readonly string[] }) {
  if (values.length === 0)
    return <p className="ui-body ce-persona__muted">{pew("personas.view.none")}</p>;
  return (
    <ul className="ce-persona__values">
      {values.map((value) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  );
}

function staffOf({ employeesMin: min, employeesMax: max }: Persona["companies"]): string {
  if (min !== null && max !== null) return pew("personas.view.staffRange", { min, max });
  if (min !== null) return pew("personas.view.staffFrom", { min });
  if (max !== null) return pew("personas.view.staffUpTo", { max });
  return pew("personas.view.anySize");
}

function SignalRules({ rules }: { rules: Persona["siteSignals"] }) {
  const signalLabel = useSignalLabel();
  const lines = (["required", "excluded", "boosted"] as const)
    .filter((kind) => rules[kind].length > 0)
    .map((kind) =>
      pew(`personas.view.siteSignals.${kind}`, { labels: rules[kind].map(signalLabel).join(", ") }),
    );
  return <Values values={lines} />;
}

export function PersonaView({ persona }: { persona: Persona }) {
  const { companies, research } = persona;
  const lines = (part: LinePart) => (
    <Shown key={part} legend={`personas.${part}.legend`} why={persona[part].why}>
      <Values values={persona[part].values} />
      {part === "titles" && persona.untitled ? (
        <p className="ui-body">{pew("personas.view.untitled")}</p>
      ) : null}
    </Shown>
  );
  return (
    <div className="ce-persona__parts">
      {lines(LINE_PARTS[0])}
      <Shown legend="personas.seniority.legend" why={persona.seniority.why}>
        <Values values={persona.seniority.values.map((level) => pew(SENIORITY[level]))} />
      </Shown>
      <Shown legend="personas.companies.legend" why={companies.why}>
        <Values values={companies.industries} />
        <p className="ui-body">{staffOf(companies)}</p>
        <Values values={companies.locations} />
      </Shown>
      {LINE_PARTS.slice(1).map(lines)}
      <Shown legend="personas.siteSignals.legend" why={persona.siteSignals.why}>
        <SignalRules rules={persona.siteSignals} />
      </Shown>
      <Shown legend="personas.research.legend" why={research.why}>
        <Values values={research.pages} />
        <p className="ui-body">{pew("personas.view.research", { pages: research.maxPages })}</p>
      </Shown>
    </div>
  );
}
