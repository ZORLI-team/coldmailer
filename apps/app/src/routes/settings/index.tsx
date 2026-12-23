/**
 * `/settings` (F-015 screens: Settings; redesign T-095, CR-114): account and
 * workspace settings open BuildBase's pre-built screens (AC-F015-4), and
 * members who left with items waiting for a new owner (CR-139); then
 * company details (CR-164), sending rules (CR-139), data and privacy (exports and deleting a person,
 * CR-139), tracking, the reply voice (CR-139), booked meetings (CR-158), finding prospects, attributes (CR-127), agents and
 * API keys, AI, the theme and, for instance admins, the deployment and first-run setup. Each
 * group is a heading over a card of rows, under T-090's page header.
 * Feature settings add their own folders here.
 */
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { sw } from "./components/messages.ts";
import { AgentSettings } from "./components/agent-row.tsx";
import { AttributesSettings } from "./attributes/components/attributes-row.tsx";
import { AppearanceSettings } from "./components/appearance-settings.tsx";
import { BuildBaseSettings } from "./components/buildbase-settings.tsx";
import { InstanceSettings } from "./components/instance-settings.tsx";
import { useSettingsStyles } from "../../styles/screens/settings.ts";
import { CompanySettings } from "./company/components/company-row.tsx";
import { DataRightsSettings } from "./data-rights/components/data-rights-section.tsx";
import { BookingSettings } from "./booking/components/booking-row.tsx";
import { ProspectingSettings } from "./contact-finding/components/prospecting-row.tsx";
import { ModelsSettings } from "./models/components/models-row.tsx";
import { ProviderAppsSettings } from "./provider-apps/components/provider-apps-row.tsx";
import { ReplyVoiceSettings } from "./reply-voice/components/reply-voice-row.tsx";
import { SendingSettings } from "./sending/components/sending-row.tsx";
import { TransfersSettings } from "./transfers/components/transfers-section.tsx";
import { TrackingSettings } from "./tracking-domains/components/tracking-domains-row.tsx";

export const Route = createFileRoute("/settings/")({
  component: SettingsScreen,
});

function SettingsScreen() {
  useSettingsStyles();
  return (
    <div className="ce-app-page ce-settings ce-settings--index">
      <PageHeader title={sw("settings.title")} text={sw("settings.text")} />
      <BuildBaseSettings />
      <TransfersSettings />
      <ProviderAppsSettings />
      <CompanySettings />
      <SendingSettings />
      <TrackingSettings />
      <ReplyVoiceSettings />
      <BookingSettings />
      <ProspectingSettings />
      <AttributesSettings />
      <DataRightsSettings />
      <AgentSettings />
      <ModelsSettings />
      <AppearanceSettings />
      <InstanceSettings />
    </div>
  );
}
