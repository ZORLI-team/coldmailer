/** "Show more" under a list that `useNextPages` reads (CR-204), with what went wrong when a page did not come. */
import { Button } from "@ce/ui";
import type { ApiError } from "@ce/client";
import type { ComponentProps, ReactNode } from "react";
import { ApiProblem } from "./problem/api-problem.tsx";

export interface NextPageButtonProps {
  pages: {
    readonly data: unknown;
    readonly error: ApiError | null;
    readonly hasNextPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly fetchNextPage: () => unknown;
  };
  area: ComponentProps<typeof ApiProblem>["area"];
  children: ReactNode;
}

export function NextPageButton({ pages, area, children }: NextPageButtonProps) {
  // The list says itself that its first page did not come.
  if (pages.data === undefined) return null;
  return (
    <>
      <ApiProblem area={area} error={pages.error} />
      {pages.hasNextPage ? (
        <div>
          <Button
            disabled={pages.isFetchingNextPage}
            onClick={() => {
              pages.fetchNextPage();
            }}
          >
            {children}
          </Button>
        </div>
      ) : null}
    </>
  );
}
