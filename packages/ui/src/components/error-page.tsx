/**
 * ErrorPage: what went wrong in plain words and a way forward: not found, no
 * access, failed, maintenance, offline (design/system/components/ErrorPage).
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface ErrorPageProps extends Omit<ComponentProps<"div">, "title"> {
  /** Small, for example "Error 404". */
  code: ReactNode;
  /** Names the problem. */
  title: ReactNode;
  /** One sentence of help. */
  text: ReactNode;
  /** A reference id people can quote to support, on failure pages. */
  reference?: ReactNode;
  actions?: ReactNode;
  /** 1 on its own page; 2 when shown inside another page. */
  headingLevel?: 1 | 2;
}

export function ErrorPage({
  code,
  title,
  text,
  reference,
  actions,
  headingLevel = 1,
  className,
  ...props
}: ErrorPageProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div data-slot="error-page" className={cn("ce-error-page", className)} {...props}>
      <p className="ce-error-page__code">{code}</p>
      <Heading className="ui-display">{title}</Heading>
      <p className="ui-body">{text}</p>
      {reference === undefined ? null : <p className="ui-small">{reference}</p>}
      {actions === undefined ? null : <div className="ce-error-page__actions">{actions}</div>}
    </div>
  );
}
