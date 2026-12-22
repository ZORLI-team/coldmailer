/** A step's button target as a router link (T-092). */
import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import type { StepLink } from "./steps.ts";

const hashOf = ({ hash }: { hash?: string }) => (hash === undefined ? {} : { hash });

export function StepAnchor({
  link,
  ...props
}: { link: StepLink } & Omit<ComponentProps<"a">, "href">) {
  if (link.to === "/campaigns/$id")
    return <Link to="/campaigns/$id" params={{ id: link.id }} {...props} />;
  if (link.to === "/personas/$id")
    return <Link to="/personas/$id" params={{ id: link.id }} {...hashOf(link)} {...props} />;
  return <Link to={link.to} {...hashOf(link)} {...props} />;
}
