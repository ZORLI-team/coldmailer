/** A step's button target as a router link (T-092). */
import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { StepLink } from "./steps.ts";

const hashOf = ({ hash }: { hash?: string }) => (hash === undefined ? {} : { hash });

export function StepAnchor({
  link,
  ...props
}: { link: StepLink } & Omit<ComponentProps<"a">, "href">) {
  if (link.to === APP_ROUTES.campaign)
    return <Link to={APP_ROUTES.campaign} params={{ id: link.id }} {...props} />;
  if (link.to === APP_ROUTES.persona)
    return <Link to={APP_ROUTES.persona} params={{ id: link.id }} {...hashOf(link)} {...props} />;
  return <Link to={link.to} {...hashOf(link)} {...props} />;
}
