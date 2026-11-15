/**
 * ActivityLog: what the agent and people did, newest first, in plain words,
 * with Undo where it still can (design/system/components/ActivityLog).
 */
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export function ActivityLog({ className, ...props }: ComponentProps<"ol">) {
  return <ol data-slot="activity-log" className={cn("ce-activity", className)} {...props} />;
}

export interface ActivityItemProps extends Omit<ComponentProps<"li">, "children"> {
  /** Who acted: the agent, a person, or something it held or paused. */
  actor: "agent" | "person" | "held";
  icon: IconName;
  /** The result, written as a result: "Stopped 3 sequences at Copperleaf". */
  text: ReactNode;
  /** Time, who and which campaign. */
  meta: ReactNode;
  /** An optional small Button, usually Undo. */
  action?: ReactNode;
}

const actorClass = {
  agent: "ce-activity__item--agent",
  person: "",
  held: "ce-activity__item--held",
} as const;

export function ActivityItem({
  actor,
  icon,
  text,
  meta,
  action,
  className,
  ...props
}: ActivityItemProps) {
  return (
    <li
      data-slot="activity-item"
      className={cn("ce-activity__item", actorClass[actor], className)}
      {...props}
    >
      <span className="ce-activity__icon">
        <Icon name={icon} />
      </span>
      <span className="ce-activity__body">
        <span className="ce-activity__text">{text}</span>
        <span className="ce-activity__meta">{meta}</span>
      </span>
      {action}
    </li>
  );
}
