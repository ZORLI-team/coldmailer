/**
 * Home's first card in a workspace with no offer, persona or sequence yet
 * (CR-151): start from the website's address, which drafts all three.
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { ht } from "./messages.ts";
import type { HomeStep } from "./steps.ts";

const DRAFTED: ReadonlySet<string> = new Set(["offer", "persona", "sequence"]);

/** Whether the website start still has all it drafts to draft. */
export function startsFromWebsite(steps: readonly HomeStep[]): boolean {
  const drafted = steps.filter((step) => DRAFTED.has(step.id));
  return drafted.length === DRAFTED.size && drafted.every((step) => step.status === "todo");
}

export function WebsiteStart() {
  return (
    <section className="ce-home-panel ce-home-first" aria-labelledby="home-website">
      <h2 id="home-website" className="ui-heading">
        {ht("website.heading")}
      </h2>
      <p className="ui-body ce-home-muted">{ht("website.text")}</p>
      <div>
        <Button asChild variant="primary">
          <Link to="/start">{ht("website.action")}</Link>
        </Button>
      </div>
    </section>
  );
}
