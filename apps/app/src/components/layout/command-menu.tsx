/**
 * The command palette (Ctrl K or Cmd K): go to any section or settings, or
 * change the theme. Restyled from the admin-dashboard's command menu.
 */
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Icon,
} from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { mainNav } from "../../config/nav.ts";
import { THEME_CHOICES, useTheme } from "../../lib/theme.tsx";
import { t } from "../../messages/index.ts";
import { THEME_LABELS } from "./user-menu.tsx";

export interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Opens the palette with Ctrl K or Cmd K. */
export function useCommandShortcut(onOpen: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onOpen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onOpen]);
}

export function CommandMenu({ open, onOpenChange }: CommandMenuProps) {
  const navigate = useNavigate();
  const { setChoice } = useTheme();
  const run = (action: () => unknown) => {
    onOpenChange(false);
    void action();
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("command.title")}
      description={t("command.description")}
    >
      <CommandInput placeholder={t("command.placeholder")} />
      <CommandList>
        <CommandEmpty>{t("command.empty")}</CommandEmpty>
        <CommandGroup heading={t("command.goTo")}>
          {mainNav.map((entry) => (
            <CommandItem
              key={entry.id}
              onSelect={() => {
                run(() =>
                  entry.to === undefined
                    ? navigate({ to: "/$section", params: { section: entry.id } })
                    : navigate({ to: entry.to }),
                );
              }}
            >
              <Icon name={entry.icon} />
              {t(entry.label)}
            </CommandItem>
          ))}
          {/* Not in the design's navigation, so reachable here too (CR-123, UI-12). */}
          <CommandItem
            onSelect={() => {
              run(() => navigate({ to: "/offers" }));
            }}
          >
            <Icon name="draft" />
            {t("command.offers")}
          </CommandItem>
          <CommandItem
            onSelect={() => {
              run(() => navigate({ to: "/sequences" }));
            }}
          >
            <Icon name="sequenceSteps" />
            {t("command.sequences")}
          </CommandItem>
          <CommandItem
            onSelect={() => {
              run(() => navigate({ to: "/settings" }));
            }}
          >
            <Icon name="settings" />
            {t("nav.settings")}
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading={t("theme.label")}>
          {THEME_CHOICES.map((choice) => (
            <CommandItem
              key={choice}
              onSelect={() => {
                run(() => {
                  setChoice(choice);
                });
              }}
            >
              {t(THEME_LABELS[choice])}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
