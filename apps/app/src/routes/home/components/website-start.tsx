/**
 * Home's first card once an agent is connected and the workspace has no
 * offer, persona or sequence yet (CR-151, CR-186): one prompt from the
 * website's address, with which the agent writes all three.
 */
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { ht } from "./messages.ts";
import type { HomeStep } from "./steps.ts";

const WRITTEN: ReadonlySet<string> = new Set(["offer", "persona", "sequence"]);

/** Whether the agent is there and still has all three to write. */
export function startsFromWebsite(steps: readonly HomeStep[]): boolean {
  const written = steps.filter((step) => WRITTEN.has(step.id));
  return (
    steps.some((step) => step.id === "agent" && step.status === "done") &&
    written.length === WRITTEN.size &&
    written.every((step) => step.status === "todo")
  );
}

export function WebsiteStart() {
  return (
    <section className="ce-home-panel ce-home-first" aria-labelledby="home-website">
      <h2 id="home-website" className="ui-heading">
        {ht("website.heading")}
      </h2>
      <p className="ui-body ce-home-muted">{ht("website.text")}</p>
      <div>
        <AgentFill prompt={gt("for.start")} label={ht("website.action")} variant="primary" />
      </div>
    </section>
  );
}
