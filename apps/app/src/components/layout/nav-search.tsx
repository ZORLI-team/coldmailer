/**
 * The search at the top of the navigation (CR-205): it opens the command
 * palette. On a tablet's rail only its icon shows. A phone has its own in
 * the top bar (phone-bars.tsx, T-090).
 */
import { Icon, Tooltip, TooltipContent, TooltipTrigger } from "@ce/ui";
import { t } from "../../messages/index.ts";

export function NavSearch({ onOpen }: { onOpen: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="ce-nav-item ce-app-nav__search" onClick={onOpen}>
          <Icon name="search" />
          <span className="ce-nav-item__label">{t("command.open")}</span>
          <kbd className="ce-kbd">{t("command.shortcut")}</kbd>
        </button>
      </TooltipTrigger>
      <TooltipContent>{t("command.tooltip")}</TooltipContent>
    </Tooltip>
  );
}
