/**
 * The workspace's `tracking` settings section (D-011, F-010): whether its
 * emails may track opens and clicks at all, and what campaigns and steps
 * track unless they say otherwise. Off by default; each switch saves at
 * once and keeps the section's other values (links never tracked, how long
 * opens and clicks are kept). In hosted mode the plan must include
 * tracking, and the server says so when it does not.
 */
import { useGetSetting, useUpdateSetting } from "@ce/client";
import { Loading, Switch, toast } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useWorkspaceChosen } from "../../../../lib/workspace-chosen.ts";
import { tdw, type TrackingDomainsWord } from "./messages.ts";

/** The workspace settings section (`apps/api/src/features/tracking/settings.ts`). */
export const TRACKING_SECTION = "tracking";

type Flag = "enabled" | "opens" | "clicks";

const FLAGS: readonly { flag: Flag; title: TrackingDomainsWord; text: TrackingDomainsWord }[] = [
  { flag: "enabled", title: "tracking.enabled", text: "tracking.enabledText" },
  { flag: "opens", title: "tracking.opens", text: "tracking.opensText" },
  { flag: "clicks", title: "tracking.clicks", text: "tracking.clicksText" },
];

export function TrackingSwitches() {
  const queryClient = useQueryClient();
  const setting = useGetSetting(
    { path: { section: TRACKING_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
  const save = useUpdateSetting({
    // Refreshed on a refusal too, so a change someone else made shows (409).
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });

  let rows;
  if (setting.isPending) rows = <Loading shape="list" label={tdw("tracking.loading")} />;
  else if (setting.isLoadingError)
    rows = <ApiProblem area="trackingDomains" error={setting.error} />;
  else {
    const stored = setting.data.setting;
    const on = (flag: Flag) => stored.value[flag] === true;
    rows = (
      <ul className="ce-app-settings__list">
        {FLAGS.map(({ flag, title, text }) => (
          <li key={flag} className="ce-app-settings__row">
            <span className="ce-app-settings__text">
              <span className="ce-app-settings__title">{tdw(title)}</span>
              <span className="ui-small">{tdw(text)}</span>
            </span>
            <Switch
              label={tdw(title)}
              checked={on(flag)}
              // Opens and clicks matter only once tracking is on.
              disabled={save.isPending || (flag !== "enabled" && !on("enabled"))}
              onCheckedChange={(next) => {
                save.mutate(
                  {
                    path: { section: TRACKING_SECTION },
                    body: { value: { ...stored.value, [flag]: next }, version: stored.version },
                  },
                  {
                    onSuccess: () => {
                      toast(
                        tdw(next ? "tracking.turnedOn" : "tracking.turnedOff", {
                          name: tdw(title),
                        }),
                      );
                    },
                  },
                );
              }}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="ce-app-settings" aria-label={tdw("tracking.heading")}>
      <h2 className="ui-title">{tdw("tracking.heading")}</h2>
      <p className="ui-body">{tdw("tracking.text")}</p>
      {rows}
      <ApiProblem area="trackingDomains" error={save.error} />
    </section>
  );
}
