/** A number that opens the threads it counts (AC-F043-3). */
import { TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { Dimension, Measure, Period } from "../queries.ts";

export interface ThreadsTarget {
  dimension: Dimension;
  key: string;
  /** How the group is named on the threads screen. */
  label: string;
}

export function ThreadLink({
  period,
  target,
  measure,
  label,
  children,
}: {
  period: Period;
  target: ThreadsTarget;
  measure: Measure;
  /** What the link opens, for screen readers. */
  label: string;
  children: ReactNode;
}) {
  return (
    <TextLink asChild>
      <Link
        to={APP_ROUTES.resultsThreads}
        aria-label={label}
        search={{
          dimension: target.dimension,
          key: target.key,
          measure,
          label: target.label,
          campaign: period.campaign,
          days: period.days,
        }}
      >
        {children}
      </Link>
    </TextLink>
  );
}
