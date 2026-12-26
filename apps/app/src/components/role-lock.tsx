/**
 * Controls a role may read but not use (CR-226): a notice says who may
 * change them, and a disabled fieldset turns off every button, field and
 * switch inside, so nobody fills in a form the server then refuses. Links
 * stay usable. While the role is still being read nothing is locked.
 */
import { Notice } from "@ce/ui";
import type { ReactNode } from "react";
import { useHolds } from "../lib/access.ts";

export interface RoleLockProps {
  /** The permission the controls need, from `@ce/core/permissions`. */
  permission: string;
  title?: string;
  /** Who may change them. */
  text: string;
  children: ReactNode;
}

export function RoleLock({ permission, title, text, children }: RoleLockProps) {
  if (useHolds(permission) !== false) return <>{children}</>;
  return (
    <>
      <Notice title={title}>{text}</Notice>
      <fieldset disabled className="ce-app-locked">
        {children}
      </fieldset>
    </>
  );
}
