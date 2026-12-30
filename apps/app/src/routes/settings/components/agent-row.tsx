/**
 * The settings page's "Agents and API keys" (T-095, CR-114; board
 * Deployment's settings list): Connect an agent, for every member, the goals (CR-255) and
 * task types (CR-185) agents work by, and
 * Settings: developers (webhooks and API keys, F-048) and the event log
 * (CR-145) for admins.
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { AGENT_PATH } from "../../../components/layout/app-nav.tsx";
import { sw } from "./messages.ts";
import { SettingsRow } from "./settings-row.tsx";

export function AgentSettings() {
  return (
    <section className="ce-app-settings" aria-label={sw("group.agents")}>
      <h2 className="ui-title">{sw("group.agents")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={sw("agent.title")}
          text={sw("agent.text")}
          action={
            <Button asChild>
              <Link to={AGENT_PATH}>{sw("agent.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={sw("settings.goals.title")}
          text={sw("settings.goals.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.goals}>{sw("settings.goals.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={sw("settings.taskTypes.title")}
          text={sw("settings.taskTypes.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.taskTypes}>{sw("settings.taskTypes.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={sw("settings.taskRules.title")}
          text={sw("settings.taskRules.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.taskRules}>{sw("settings.taskRules.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={sw("settings.developers.title")}
          text={sw("settings.developers.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.developers}>{sw("settings.developers.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={sw("settings.events.title")}
          text={sw("settings.events.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.events}>{sw("settings.events.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
