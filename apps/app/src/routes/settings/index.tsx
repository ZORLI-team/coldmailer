/**
 * `/settings` (F-015 screens: Settings): account and workspace settings open
 * BuildBase's pre-built screens (AC-F015-4); the theme; and, for instance
 * admins, first-run setup. Feature settings add their own folders here.
 */
import { createFileRoute } from "@tanstack/react-router";
import { t } from "../../messages/index.ts";
import { AppearanceSettings } from "./components/appearance-settings.tsx";
import { BuildBaseSettings } from "./components/buildbase-settings.tsx";
import { DevelopersSettings } from "./developers/components/developers-row.tsx";
import { InstanceSettings } from "./components/instance-settings.tsx";
import { CrmSettings } from "./crm/components/crm-row.tsx";
import { ProspectingSettings } from "./discovery/components/prospecting-row.tsx";
import { ModelsSettings } from "./models/components/models-row.tsx";
import { SlackSettings } from "./notifications/components/slack-row.tsx";
import { ProviderAppsSettings } from "./provider-apps/components/provider-apps-row.tsx";
import { TrackingSettings } from "./tracking-domains/components/tracking-domains-row.tsx";

export const Route = createFileRoute("/settings/")({
  component: SettingsScreen,
});

function SettingsScreen() {
  return (
    <div className="ce-app-page">
      <h1 className="ui-display">{t("settings.title")}</h1>
      <p className="ui-body">{t("settings.text")}</p>
      <BuildBaseSettings />
      <ProviderAppsSettings />
      <ModelsSettings />
      <ProspectingSettings />
      <TrackingSettings />
      <SlackSettings />
      <DevelopersSettings />
      <CrmSettings />
      <AppearanceSettings />
      <InstanceSettings />
    </div>
  );
}
