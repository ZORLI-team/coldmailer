/**
 * The bar above every page on a tablet and a desktop: it opens the command
 * palette. A phone has its own top bar (phone-bars.tsx, T-090).
 */
import { Button, Icon, Tooltip, TooltipContent, TooltipTrigger } from "@ce/ui";
import { t } from "../../messages/index.ts";

export interface AppHeaderProps {
  onOpenCommand: () => void;
}

export function AppHeader({ onOpenCommand }: AppHeaderProps) {
  return (
    <header className="ce-app-header">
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
