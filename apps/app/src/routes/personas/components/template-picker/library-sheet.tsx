/**
 * The shared template library in a side sheet (F-035; CR-070), for persona
 * and sequence templates alike: an industry's playbook or every template,
 * each with what it holds and the button that starts from it. An empty
 * library, or one BuildBase cannot serve just now, says so; a person can
 * always start from a blank form instead.
 */
import type { ApiError } from "@ce/client";
import {
  Button,
  EmptyState,
  Field,
  Notice,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetClose,
  SheetContent,
  Skeleton,
  StatusChip,
} from "@ce/ui";
import type { ReactNode } from "react";
import { t } from "../../../../messages/index.ts";

export interface LibraryTemplate {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly industry: string | null;
}

export interface LibraryList<Item extends LibraryTemplate> {
  readonly isPending: boolean;
  readonly error: ApiError | null;
  readonly data?: { readonly items: readonly Item[]; readonly industries: readonly string[] };
}

export interface LibrarySheetProps<Item extends LibraryTemplate> {
  title: string;
  text: string;
  emptyTitle: string;
  emptyText: string;
  templates: LibraryList<Item>;
  industry: string | null;
  onIndustry: (industry: string | null) => void;
  /** One line on what the template holds. */
  summary: (item: Item) => ReactNode;
  starting: boolean;
  startError: ApiError | null;
  onStart: (item: Item) => void;
  onClose: () => void;
}

const EVERY_INDUSTRY = "__all";

function LibraryProblem({ error }: { error: ApiError }) {
  const unreachable =
    error.code === "dependency.unavailable" || error.code === "buildbase.api_token_refused";
  return (
    <Notice tone="caution" title={t("templates.problemTitle")} role="alert">
      {error.code === "auth.forbidden"
        ? t("templates.forbidden")
        : error.code === "template_library.not_found"
          ? t("templates.notFound")
          : unreachable
            ? t("templates.unreachable")
            : error.message}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}

export function LibrarySheet<Item extends LibraryTemplate>(props: LibrarySheetProps<Item>) {
  const { templates, industry, starting } = props;
  const industries = templates.data?.industries ?? [];
  let body;
  if (templates.error !== null) body = <LibraryProblem error={templates.error} />;
  else if (templates.isPending || templates.data === undefined)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("templates.loading")} />;
  else if (templates.data.items.length === 0)
    body = <EmptyState title={props.emptyTitle} text={props.emptyText} />;
  else
    body = (
      <ul className="ce-app-settings__list" aria-label={props.title}>
        {templates.data.items.map((item) => (
          <li key={item.id} className="ce-app-settings__row" aria-label={item.name}>
            <span className="ce-app-settings__text">
              <span className="ce-app-settings__title">{item.name}</span>
              {item.industry === null ? null : (
                <span>
                  <StatusChip quiet>{item.industry}</StatusChip>
                </span>
              )}
              {item.description === null ? null : (
                <span className="ui-small">{item.description}</span>
              )}
              <span className="ui-small">{props.summary(item)}</span>
            </span>
            <Button
              disabled={starting}
              onClick={() => {
                props.onStart(item);
              }}
            >
              {t("templates.start", { name: item.name })}
            </Button>
          </li>
        ))}
      </ul>
    );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <SheetContent
        title={props.title}
        description={props.text}
        closeLabel={t("app.close")}
        footer={
          <SheetClose asChild>
            <Button>{t("app.cancel")}</Button>
          </SheetClose>
        }
      >
        <div className="ce-app-form">
          {industries.length === 0 ? null : (
            <Field label={t("templates.industry")}>
              {(wiring) => (
                <Select
                  value={industry ?? EVERY_INDUSTRY}
                  onValueChange={(picked) => {
                    props.onIndustry(picked === EVERY_INDUSTRY ? null : picked);
                  }}
                >
                  <SelectTrigger {...wiring}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EVERY_INDUSTRY}>{t("templates.everyIndustry")}</SelectItem>
                    {industries.map((each) => (
                      <SelectItem key={each} value={each}>
                        {each}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          {props.startError === null ? null : <LibraryProblem error={props.startError} />}
          {body}
        </div>
      </SheetContent>
    </Sheet>
  );
}
