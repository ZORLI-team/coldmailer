/**
 * Home's "Where everyone is" (CR-204): how many people and companies are at
 * each stage, each number a link to who they are. The stages with nobody in
 * them are left out here; People and Companies list every stage. Shown once
 * there is someone to count.
 */
import { Link, type LinkProps } from "@tanstack/react-router";
import { usePlaceCounts } from "../../../components/places/queries.ts";
import {
  COMPANY_STAGES,
  companyStage,
  everyone,
  PERSON_STAGES,
  personStage,
} from "../../../components/places/stages.ts";
import { formatCount } from "../../../lib/format.ts";
import { ht } from "./messages.ts";

interface Place {
  readonly name: string;
  readonly count: number;
  readonly link: Pick<LinkProps, "to" | "search">;
}

function Places({ heading, places }: { heading: string; places: readonly Place[] }) {
  const taken = places.filter(({ count }) => count > 0);
  if (taken.length === 0) return null;
  return (
    <div className="ce-home-everyone__group">
      <h3 className="ui-label">{heading}</h3>
      <ul className="ce-home-everyone">
        {taken.map(({ name, count, link }) => (
          <li key={name}>
            <Link className="ce-home-everyone__link" {...link}>
              <span>{name}</span> <strong>{formatCount(count)}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Everyone() {
  const { data } = usePlaceCounts();
  if (data === undefined) return null;
  const { people, companies } = data;
  const all = { people: everyone(people), companies: everyone(companies) };
  if (all.people + all.companies === 0) return null;
  return (
    <section className="ce-home-panel" aria-labelledby="home-everyone">
      <h2 id="home-everyone" className="ui-heading ce-home-now__title">
        {ht("everyone.heading")}
      </h2>
      <Places
        heading={ht("everyone.people", { count: formatCount(all.people) })}
        places={PERSON_STAGES.map((stage) => ({
          name: personStage(stage),
          count: people[stage],
          link: { to: "/people", search: { stage } },
        }))}
      />
      <Places
        heading={ht("everyone.companies", { count: formatCount(all.companies) })}
        places={COMPANY_STAGES.map((stage) => ({
          name: companyStage(stage),
          count: companies[stage],
          link: { to: "/companies", search: { stage } },
        }))}
      />
    </section>
  );
}
