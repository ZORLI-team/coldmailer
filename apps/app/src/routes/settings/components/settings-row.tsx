/** One setting: what it is, one sentence on what it holds, and the action that opens it. */
import type { ReactNode } from "react";

export interface SettingsRowProps {
  title: ReactNode;
  text: ReactNode;
  action: ReactNode;
}

export function SettingsRow({ title, text, action }: SettingsRowProps) {
  return (
    <li className="ce-app-settings__row">
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">{title}</span>
        <span className="ui-small">{text}</span>
      </span>
      {action}
    </li>
  );
}
