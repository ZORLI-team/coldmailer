/**
 * The signed-in person at the foot of the navigation: their account screens
 * (BuildBase's pre-built screens, AC-F015-4), the theme, and signing out.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import {
  Avatar,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { SIGN_IN_PATH } from "../../config/public-paths.ts";
import { THEME_CHOICES, useTheme, type ThemeChoice } from "../../lib/theme.tsx";
import { initialsOf } from "../../lib/workspace.ts";
import { t, type MessageKey } from "../../messages/index.ts";
import { OwnTime } from "../time-zone/own-time.tsx";
import { ConfirmDialog } from "../confirm-dialog.tsx";

export const THEME_LABELS: Readonly<Record<ThemeChoice, MessageKey>> = {
  light: "theme.light",
  dark: "theme.dark",
  system: "theme.system",
};

export function UserMenu() {
  const { user, signOut, openWorkspaceSettings } = useSaaSAuth();
  const { choice, setChoice } = useTheme();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const name = user?.name ?? user?.email ?? "";

  const onSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      setConfirming(false);
      await navigate({ to: SIGN_IN_PATH });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="ce-app-user">
          <Avatar initials={initialsOf(name)} />
          <span className="ce-app-user__text">
            <span className="ce-app-user__name">{name}</span>
            <span className="ce-app-user__email ui-small">{user?.email ?? ""}</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          <DropdownMenuItem
            onSelect={() => {
              openWorkspaceSettings("profile");
            }}
          >
            <Icon name="personas" />
            {t("user.profile")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              openWorkspaceSettings("notifications");
            }}
          >
            <Icon name="notifications" />
            {t("user.notifications")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>
            {t("user.time")} <OwnTime />
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{t("theme.label")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={choice}
            onValueChange={(value) => {
              const next = THEME_CHOICES.find((option) => option === value);
              if (next !== undefined) setChoice(next);
            }}
          >
            {THEME_CHOICES.map((option) => (
              <DropdownMenuRadioItem key={option} value={option}>
                {t(THEME_LABELS[option])}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setConfirming(true);
            }}
          >
            <Icon name="signOut" />
            {t("user.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("user.signOutTitle")}
        text={t("user.signOutText")}
        confirmLabel={t("user.signOut")}
        busy={signingOut}
        onConfirm={() => void onSignOut()}
      />
    </>
  );
}
