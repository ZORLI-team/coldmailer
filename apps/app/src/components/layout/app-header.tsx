/**
 * The bar above every page: on phones it opens the navigation; everywhere it
 * opens the command palette.
 */
import { Button, Icon, Tooltip, TooltipContent, TooltipTrigger } from "@ce/ui";
import { t } from "../../messages/index.ts";

export interface AppHeaderProps {
  onOpenNav: () => void;
  onOpenCommand: () => void;
}

export function AppHeader({ onOpenNav, onOpenCommand }: AppHeaderProps) {
  return (
    <header className="ce-app-header">
      <Button variant="quiet" className="ce-app-header__menu" onClick={onOpenNav}>
        <Icon name="openMenu" />
        {t("nav.menu")}
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="quiet" className="ce-app-header__search" onClick={onOpenCommand}>
            <Icon name="search" />
            {t("command.open")}
            <kbd className="ce-kbd">{t("command.shortcut")}</kbd>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("command.tooltip")}</TooltipContent>
      </Tooltip>
    </header>
  );
}
