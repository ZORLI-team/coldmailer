/**
 * NotificationCenter: what happened while people were away, newest first,
 * each item opening the exact place to act
 * (design/system/components/NotificationCenter).
 */
import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface NotificationCenterProps extends Omit<ComponentProps<"section">, "title"> {
  title: ReactNode;
  /** "Mark all read", as a quiet small Button. */
  action?: ReactNode;
}

export function NotificationCenter({
  title,
  action,
  className,
  children,
  ...props
}: NotificationCenterProps) {
  return (
    <section
      data-slot="notification-center"
      className={cn("ce-notifications", className)}
      {...props}
    >
      <div className="ce-notifications__head">
        <h2 className="ce-notifications__title">{title}</h2>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

export interface NotificationItemProps extends Omit<ComponentProps<"a">, "title"> {
  /** The news. */
  title: ReactNode;
  /** The one detail that helps decide what to do. */
  text?: ReactNode;
  time: ReactNode;
  unread?: boolean;
  asChild?: boolean;
}

export function NotificationItem({
  title,
  text,
  time,
  unread = false,
  asChild = false,
  className,
  children,
  ...props
}: NotificationItemProps) {
  const Comp = asChild ? Slot : "a";
  return (
    <Comp
      data-slot="notification-item"
      className={cn("ce-notification", unread && "ce-notification--unread", className)}
      {...props}
    >
      {asChild ? <Slottable>{children}</Slottable> : null}
      <span className="ce-notification__body">
        <span className="ce-notification__title">{title}</span>
        {text === undefined ? null : <span className="ce-notification__text">{text}</span>}
      </span>
      <span className="ce-notification__time">{time}</span>
    </Comp>
  );
}
