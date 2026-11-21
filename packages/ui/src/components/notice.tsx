/**
 * Notice: a short message inside one pane: the agent's read, a problem to fix
 * or a neutral fact (design/system/components/Notice). Never says "error".
 */
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export const noticeVariants = cva("ce-notice", {
  variants: {
    tone: { neutral: "", agent: "ce-notice--agent", caution: "ce-notice--caution" },
  },
  defaultVariants: { tone: "neutral" },
});

const toneIcon: Record<"neutral" | "agent" | "caution", IconName> = {
  neutral: "information",
  agent: "agentAction",
  caution: "needsYou",
};

export interface NoticeProps
  extends Omit<ComponentProps<"div">, "title">, VariantProps<typeof noticeVariants> {
  /** The conclusion or the news, in bold before the detail. */
  title?: ReactNode;
  /** The fixing action: a caution Button, for example "Reconnect". */
  actions?: ReactNode;
}

export function Notice({ tone, title, actions, className, children, ...props }: NoticeProps) {
  return (
    <div data-slot="notice" className={cn(noticeVariants({ tone }), className)} {...props}>
      <Icon name={toneIcon[tone ?? "neutral"]} />
      <div className="ce-notice__body">
        {title === undefined ? null : <strong>{title} </strong>}
        {children}
      </div>
      {actions === undefined ? null : <div className="ce-notice__actions">{actions}</div>}
    </div>
  );
}
