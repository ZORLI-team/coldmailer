/**
 * The company screens' data (F-036): the workspace's companies a page at a
 * time, one company with its people, and the two steps of an import
 * (preview, then import), which refresh the companies once an import lands,
 * and changing a person there (CR-163).
 */
import {
  useApiClient,
  useGetCompany,
  usePreviewImport,
  useGetImport,
  useListImports,
  useRecordWin,
  useRunImport,
  useUndoWin,
  useUpdateContact,
  type ApiError,
  type Schemas,
} from "@ce/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { IMPORT_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  ANY_ATTRIBUTE,
  attributeQueryOf,
  type AttributeChoice,
} from "../../components/attributes/filter-choice.ts";
import type { CompanyStage } from "../../components/places/stages.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { useEveryPage } from "../../lib/every-page.ts";
import { useRefresher } from "../../lib/refresh.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";

export type CompanySummary = Schemas.CompanySummary;
export type Company = Schemas.Company;
export type Person = Company["people"][number];
export type Win = Schemas.Win;
export type ImportInput = Schemas.ImportInput;
export type ImportPreview = Schemas.ImportPreview;
export type ImportResult = Schemas.Import;
export type ImportSkip = Schemas.ImportSkip;
export type ImportMapping = Schemas.ImportMapping;
export type ImportAttributes = Schemas.ImportAttributes;
export type ImportField = keyof ImportMapping;

export type SiteSignal = Schemas.SiteSignal;
export type OwnSignalSeen = Schemas.OwnSiteSignalSeen;

/**
 * Which site signals a list keeps (CR-141): one seen, one not seen, or
 * neither; a catalog code or the id of the workspace's own (CR-180).
 */
export interface SignalChoice {
  readonly signal: string | null;
  readonly withoutSignal: string | null;
}

export const ANY_SIGNAL: SignalChoice = Object.freeze({ signal: null, withoutSignal: null });

export interface CompanyFilter {
  readonly archived?: boolean;
  readonly signals?: SignalChoice;
  readonly search?: string;
  /** Only those with a saved detail (CR-261). */
  readonly saved?: AttributeChoice;
  readonly stage?: CompanyStage | undefined;
  /** Only what this import added (CR-247). */
  readonly importId?: string | undefined;
}

/** The companies, newest first, page after page. */
export function useCompanyPages({
  archived = false,
  signals = ANY_SIGNAL,
  search = "",
  saved = ANY_ATTRIBUTE,
  stage,
  importId,
}: CompanyFilter) {
  const client = useApiClient();
  const query = {
    ...(archived ? { archived: "true" as const } : {}),
    ...(signals.signal === null ? {} : { signal: signals.signal }),
    ...(signals.withoutSignal === null ? {} : { withoutSignal: signals.withoutSignal }),
    ...(search === "" ? {} : { q: search }),
    ...attributeQueryOf(saved),
    ...(stage === undefined ? {} : { stage }),
    ...(importId === undefined ? {} : { importId }),
  };
  return useNextPages<CompanySummary>(["listCompanies", query], (cursor) =>
    client.call("listCompanies", { query: { ...query, ...pageFrom(cursor) } }),
  );
}

export function useCompany(id: string) {
  return useGetCompany({ path: { id } }, { enabled: useWorkspaceChosen() });
}

/** What came of outreach here (CR-255), newest first, without what was taken back. */
export function useWins(companyId: string) {
  const client = useApiClient();
  return useEveryPage<Win>(["listWins", companyId], true, (cursor) =>
    client.call("listWins", {
      query: { companyId, status: ["waiting", "won", "lost"], ...pageFrom(cursor) },
    }),
  );
}

export function useWinChanges() {
  const refresh = useRefresher()("listWins", "getResults", "listTasks");
  return {
    record: useRecordWin({ onSuccess: refresh }),
    undo: useUndoWin({ onSuccess: refresh }),
  };
}

/** A changed person also shows in Review, in the campaigns' lists and beside their threads. */
export function usePersonSave() {
  const queryClient = useQueryClient();
  return useUpdateContact({
    onSuccess: () =>
      Promise.all(
        [
          "getCompany",
          "getAccount",
          "getCompanyTimeline",
          "listPeople",
          "getReviewItem",
          "listReviewQueue",
          "getProspectDirectory",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
  });
}

const IMPORT_CHANGES = [
  "listCompanies",
  "countPlaces",
  "listPeople",
  "listImports",
  "getCompany",
  "getPersonaResearch",
  "listNewPeople",
];

/** The import as it stands: a large one is read again while the queue works on it (CR-232). */
export function useImportProgress(started: ImportResult) {
  const queryClient = useQueryClient();
  const progress = useGetImport(
    { path: { id: started.id } },
    {
      enabled: started.status === "running",
      refetchInterval: ({ state }) =>
        state.data === undefined || state.data.status === "running"
          ? IMPORT_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
          : false,
    },
  );
  const current = progress.data ?? started;
  const { rowsDone } = current;
  useEffect(() => {
    if (rowsDone === 0) return;
    for (const key of IMPORT_CHANGES) void queryClient.invalidateQueries({ queryKey: [key] });
  }, [queryClient, rowsDone]);
  return current;
}

export function useImportSteps() {
  const queryClient = useQueryClient();
  return {
    preview: usePreviewImport(),
    run: useRunImport({
      onSuccess: () =>
        Promise.all(
          IMPORT_CHANGES.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
        ),
    }),
  };
}

/** The latest imports, newest first. */
export function useRecentImports() {
  return useListImports({}, { enabled: useWorkspaceChosen() });
}

export interface UndoneImport {
  readonly archived: number;
  readonly inUse: number;
}

/** Undoes an import (CR-247): the API archives a part of its companies a call, until none are left. */
export function useUndoImport() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation<UndoneImport, ApiError, string>({
    mutationFn: async (id) => {
      let archived = 0;
      for (;;) {
        const answer = await client.call("undoImport", { path: { id } });
        archived += answer.archived;
        if (answer.left === 0 || answer.archived === 0) return { archived, inUse: answer.inUse };
      }
    },
    // Also after a failure: the parts before it are archived.
    onSettled: () =>
      Promise.all(IMPORT_CHANGES.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}
