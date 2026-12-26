/**
 * The phone's menu (T-090, CR-114): one sheet from the bottom, opened by the
 * top bar's Menu and the bottom bar's More. "Pause all sending" comes first,
 * so the safety stop is one tap away; then every section, Connect an agent,
 * settings and the signed-in person.
 */
import { Sheet, SheetContent } from "@ce/ui";
import { t } from "../../messages/index.ts";
import { AccountLinks, SectionLinks } from "./app-nav.tsx";
import { PauseAllButton } from "./pause-all.tsx";
import { UserMenu } from "./user-menu.tsx";

export interface MenuSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MenuSheet({ open, onOpenChange }: MenuSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="ce-app-menu-sheet" title={t("nav.menu")} closeLabel={t("app.close")}>
        <PauseAllButton />
        {/* Closes on any link, also the open section's own, which changes no path (CR-227). */}
        <div
          className="ce-app-menu-sheet__links"
          onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest("a") !== null)
              onOpenChange(false);
          }}
        >
          <SectionLinks />
          <AccountLinks />
        </div>
        <UserMenu />
      </SheetContent>
    </Sheet>
  );
}
