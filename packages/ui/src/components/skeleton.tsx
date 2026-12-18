/**
 * Skeleton: the shape of content while it loads (design/system/components/Skeleton).
 * Pick a `shape` (a line of text, a heading, a row) or size it with token
 * utilities to match the real content; the container sets aria-busy.
 * LoadingScreen holds
 * skeleton lines in the middle of the page while the app starts. Loading
 * (CR-138) is content loading in place: a status that screen readers hear,
 * with skeletons shaped like what is coming (one row, a list, or a page).
 */
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export type SkeletonShape = "line" | "title" | "row";

export interface SkeletonProps extends ComponentProps<"span"> {
  shape?: SkeletonShape;
}

export function Skeleton({ shape, className, ...props }: SkeletonProps) {
  return (
    <span
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("ce-skeleton", shape === undefined ? null : `ce-skeleton--${shape}`, className)}
      {...props}
    />
  );
}

export interface LoadingScreenProps extends ComponentProps<"div"> {
  /** What screen readers hear while the app loads, such as "Loading". */
  label: string;
}

/** A whole page while the app starts: quiet skeleton lines, never a spinner. */
export function LoadingScreen({ label, className, ...props }: LoadingScreenProps) {
  return (
    <div
      data-slot="loading-screen"
      role="status"
      aria-live="polite"
      className={cn("ce-loading-screen", className)}
      {...props}
    >
      <span className="ce-sr-only">{label}</span>
      <div className="ce-loading-screen__body" aria-hidden="true">
        <Skeleton shape="title" />
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>
    </div>
  );
}

export type LoadingShape = "row" | "list" | "page";

const LOADING_SHAPES: Readonly<Record<LoadingShape, readonly SkeletonShape[]>> = {
  row: ["row"],
  list: ["row", "row", "row"],
  page: ["title", "line", "line", "line"],
};

export interface LoadingProps extends ComponentProps<"div"> {
  /** What screen readers hear while it loads, such as "Loading campaigns". */
  label: string;
  /** One row (a section or a control), a list of rows, or a page (a heading and lines). */
  shape?: LoadingShape;
}

export function Loading({ label, shape = "row", className, ...props }: LoadingProps) {
  return (
    <div
      data-slot="loading"
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn("ce-loading", className)}
      {...props}
    >
      <span className="ce-sr-only">{label}</span>
      {LOADING_SHAPES[shape].map((each, index) => (
        <Skeleton key={index} shape={each} />
      ))}
    </div>
  );
}
