/**
 * The form that changes the sending rules (CR-139): a workspace's own, each
 * number with the server's limit under it and what is wrong beside it before
 * it is saved, or the server's, which are those limits (CR-244).
 */
import { BOUNCE_PAUSE_MIN_HIGHEST, BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem, type ProblemError } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { RULE_KEYS, SENDING_SECTION, type RuleLimit, type SendingRules } from "../queries.ts";
import { snw, type SendingWord } from "./messages.ts";

const FORM_ID = "sending-rules-form";
/** The bounce rate is stored as a share and shown as a percentage. */
const PERCENT = 100;

const LABELS: Readonly<Record<keyof SendingRules, SendingWord>> = {
  dailyCap: "sending.dailyCap",
  rampStartPerDay: "sending.rampStart",
  rampStepPerDay: "sending.rampStep",
  spacingMinSeconds: "sending.spacingMin",
  spacingMaxSeconds: "sending.spacingMax",
  bouncePauseRate: "sending.bounceRate",
  bouncePauseMin: "sending.bounceMin",
  firstEmailMaxWords: "sending.maxWords",
  firstEmailMaxLinks: "sending.maxLinks",
};

const HINTS: Readonly<Partial<Record<keyof SendingRules, SendingWord>>> = {
  dailyCap: "sending.dailyCapHint",
  bouncePauseMin: "sending.bounceMinHint",
};

const LEAST_ONE: ReadonlySet<keyof SendingRules> = new Set([
  "dailyCap",
  "rampStartPerDay",
  "bouncePauseMin",
]);

const MOST: Readonly<Partial<Record<keyof SendingRules, number>>> = {
  bouncePauseRate: PERCENT,
  bouncePauseMin: BOUNCE_PAUSE_MIN_HIGHEST,
};

type Draft = Record<keyof SendingRules, string>;

export const shownRule = (key: keyof SendingRules, value: number) =>
  key === "bouncePauseRate"
    ? String(Math.round(value * PERCENT * PERCENT) / PERCENT)
    : String(value);

function draftOf(rules: SendingRules): Draft {
  const draft = {} as Draft;
  for (const key of RULE_KEYS) draft[key] = shownRule(key, rules[key]);
  return draft;
}

function valueOf(draft: Draft): SendingRules {
  const rules = {} as SendingRules;
  for (const key of RULE_KEYS) {
    const number = Number(draft[key]);
    rules[key] = key === "bouncePauseRate" ? number / PERCENT : number;
  }
  return rules;
}

const boundWords = (limit: RuleLimit, most: SendingWord, least: SendingWord) =>
  snw(limit.direction === "atMost" ? most : least, { bound: shownRule(limit.field, limit.bound) });

/** What is wrong with one number, or undefined. */
function wrongWith(
  key: keyof SendingRules,
  rules: SendingRules,
  limit: RuleLimit | undefined,
): string | undefined {
  if (limit !== undefined) {
    const past = limit.direction === "atMost" ? rules[key] > limit.bound : rules[key] < limit.bound;
    if (past) return boundWords(limit, "sending.overMost", "sending.underLeast");
  }
  return key === "spacingMaxSeconds" && rules.spacingMinSeconds > rules.spacingMaxSeconds
    ? snw("sending.gapOrder")
    : undefined;
}

function hintOf(key: keyof SendingRules, limit: RuleLimit | undefined): string | undefined {
  const hint = HINTS[key];
  const words = [
    ...(hint === undefined ? [] : [snw(hint, { days: BOUNCE_PAUSE_WINDOW_DAYS })]),
    ...(limit === undefined ? [] : [boundWords(limit, "sending.atMost", "sending.atLeast")]),
  ];
  return words.length === 0 ? undefined : words.join(" ");
}

/** The save of either section: the workspace's, or the server's. */
interface RulesSave {
  readonly isPending: boolean;
  readonly error: ProblemError | null;
  readonly mutate: (
    input: {
      path: { section: string };
      body: { value: Record<string, unknown>; version: number };
    },
    options: { onSuccess: () => void },
  ) => void;
}

export interface RulesSheetProps {
  title: string;
  text: string;
  rules: SendingRules;
  version: number;
  /** The server's limits on them; none for the server's own numbers. */
  limits: readonly RuleLimit[];
  save: RulesSave;
  onClose: () => void;
}

export function RulesSheet({
  title,
  text,
  rules,
  version,
  limits,
  save,
  onClose,
}: RulesSheetProps) {
  const [draft, setDraft] = useState<Draft>(draftOf(rules));
  const typed = valueOf(draft);
  const fields = RULE_KEYS.map((key) => {
    const limit = limits.find(({ field }) => field === key);
    const error = draft[key] === "" ? undefined : wrongWith(key, typed, limit);
    return { key, error, hint: hintOf(key, limit) };
  });
  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (fields.some(({ error }) => error !== undefined)) {
      event.currentTarget.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }
    save.mutate(
      { path: { section: SENDING_SECTION }, body: { value: { ...typed }, version } },
      {
        onSuccess: () => {
          toast(snw("sending.saved"));
          onClose();
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={title}
        description={text}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button busy={save.isPending} type="submit" form={FORM_ID} variant="primary">
              {snw("sending.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          {fields.map(({ key, error, hint }) => (
            <Field key={key} label={snw(LABELS[key])} hint={hint} error={error}>
              <Input
                type="number"
                inputMode={key === "bouncePauseRate" ? "decimal" : "numeric"}
                min={LEAST_ONE.has(key) ? 1 : 0}
                max={MOST[key]}
                step={key === "bouncePauseRate" ? "any" : 1}
                required
                value={draft[key]}
                onChange={(event) => {
                  setDraft({ ...draft, [key]: event.target.value });
                }}
              />
            </Field>
          ))}
          <ApiProblem area="sending" error={save.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}
