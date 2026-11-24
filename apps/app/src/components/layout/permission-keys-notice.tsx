/**
 * The shell's notice for a member whose role holds none of the app's
 * permission keys (CR-123, FLOW-7, `lib/permission-keys.ts`): shown above the
 * page from the first such refusal until the person dismisses it, with the
 * guide to setting the keys up in BuildBase.
 */
import { docsUrl } from "@ce/brand";
import { Button, Notice, TextLink } from "@ce/ui";
import { useEffect, useState } from "react";
import { onMissingKeys } from "../../lib/permission-keys.ts";
import { st } from "./messages.ts";

const GUIDE = docsUrl("docs/permissions.md#setting-it-up-in-the-buildbase-console");

export function PermissionKeysNotice() {
  const [shown, setShown] = useState(false);
  useEffect(
    () =>
      onMissingKeys(() => {
        setShown(true);
      }),
    [],
  );
  if (!shown) return null;
  return (
    <div className="ce-app-page">
      <Notice tone="caution" title={st("permissionKeys.title")} role="alert">
        {st("permissionKeys.text")} <TextLink href={GUIDE}>{st("permissionKeys.guide")}</TextLink>
        <div>
          <Button
            variant="quiet"
            onClick={() => {
              setShown(false);
            }}
          >
            {st("permissionKeys.dismiss")}
          </Button>
        </div>
      </Notice>
    </div>
  );
}
