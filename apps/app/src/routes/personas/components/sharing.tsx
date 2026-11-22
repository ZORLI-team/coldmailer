/**
 * Who sees a persona (AC-F034-4): only its owner, or everyone in the
 * workspace. Its owner shares or un-shares it in place, through the
 * ownership routes (F-013); nothing is copied.
 */
import { Button, StatusChip, toast } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Persona, PersonaChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export function Sharing({ persona, share }: { persona: Persona; share: PersonaChanges["share"] }) {
  const shared = persona.scope === "shared";
  let text = t("personas.share.personal");
  if (shared) text = persona.mine ? t("personas.share.shared") : t("personas.share.sharedByOwner");
  return (
    <div className="ce-persona__sharing">
      <StatusChip tone={shared ? "positive" : "neutral"}>
        {t(shared ? "personas.shared" : "personas.personal")}
      </StatusChip>
      <span className="ui-small">{text}</span>
      {persona.mine ? (
        <Button
          size="sm"
          disabled={share.isPending}
          onClick={() => {
            const scope = shared ? "personal" : "shared";
            share.mutate(
              { path: { type: "persona", id: persona.id }, body: { scope } },
              {
                onSuccess: () => {
                  toast(t(shared ? "personas.share.personalDone" : "personas.share.sharedDone"));
                },
              },
            );
          }}
        >
          {t(shared ? "personas.share.unshare" : "personas.share.share")}
        </Button>
      ) : null}
      <ApiProblem area="personas" error={share.error} />
    </div>
  );
}
