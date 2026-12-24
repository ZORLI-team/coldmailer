/** Who researches companies (CR-185): the workspace's agents as tasks, or the built-in AI. */
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { SETTINGS_UPDATE, useHolds } from "../../../../lib/access.ts";
import { useAgentWork } from "../queries.ts";
import { ttw } from "./messages.ts";
import { WorkSwitch } from "./work-switch.tsx";

export function ResearchWork() {
  const { research: on, error, saving, change } = useAgentWork();
  const mayChange = useHolds(SETTINGS_UPDATE) === true;
  if (on === undefined) return null;
  return (
    <section className="ce-app-settings" aria-label={ttw("research.heading")}>
      <h2 className="ui-title">{ttw("research.heading")}</h2>
      <ApiProblem area="tasks" error={error} />
      <ul className="ce-app-settings__list">
        <WorkSwitch
          work="research"
          on={on}
          busy={saving}
          onChange={
            mayChange
              ? (next, done) => {
                  change({ research: next }, done);
                }
              : undefined
          }
        />
      </ul>
    </section>
  );
}
