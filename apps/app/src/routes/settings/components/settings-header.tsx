/**
 * The head of every settings screen (T-095, CR-114): the way back to
 * Settings, then T-090's page header (the title, one line why, the actions;
 * full width under the title on a phone). It also brings the settings
 * screens' shared layout (settings.css): one-column forms and stacked table
 * rows below 834 px.
 */
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { sw } from "./messages.ts";
import "../../../styles/screens/settings.css";

export interface SettingsHeaderProps {
  title: ReactNode;
  text?: ReactNode;
  actions?: ReactNode;
}

export function SettingsHeader({ title, text, actions }: SettingsHeaderProps) {
  return (
    <PageHeader
      back={<Link to={APP_ROUTES.settings}>{sw("providerApps.back")}</Link>}
      title={title}
      text={text}
      actions={actions}
    />
  );
}
