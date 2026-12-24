/** Which types of task one agent may take (CR-185); none ticked is all of them. */
import {
  Button,
  CheckboxField,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  toast,
} from "@ce/ui";
import { useState } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { t } from "../../../messages/index.ts";
import type { TaskAgent, TaskType, useAgentChanges } from "../queries.ts";
import { tkw } from "./messages.ts";

export interface AgentTypesProps {
  agent: TaskAgent;
  types: readonly TaskType[];
  limit: ReturnType<typeof useAgentChanges>["limit"];
  onClose: () => void;
}

export function AgentTypes({ agent, types, limit, onClose }: AgentTypesProps) {
  const [picked, setPicked] = useState<readonly string[]>(agent.typeIds ?? []);
  const save = () => {
    limit.mutate(
      {
        path: { agentId: agent.id },
        body: { typeIds: picked.length === 0 ? null : [...picked] },
      },
      {
        onSuccess: () => {
          toast(tkw("agents.chooseSaved"));
          onClose();
        },
      },
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogBody>
          <DialogTitle>{tkw("agents.chooseOne", { agent: agent.name })}</DialogTitle>
          <DialogDescription>{tkw("agents.chooseText")}</DialogDescription>
          <ApiProblem area="tasks" error={limit.error} />
          <div className="ce-agent__types">
            {types.map((type) => (
              <CheckboxField
                key={type.id}
                label={type.name}
                checked={picked.includes(type.id)}
                onCheckedChange={(checked) => {
                  setPicked(
                    checked === true
                      ? [...picked, type.id]
                      : picked.filter((each) => each !== type.id),
                  );
                }}
              />
            ))}
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button disabled={limit.isPending}>{t("app.cancel")}</Button>
          </DialogClose>
          <Button
            variant="primary"
            busy={limit.isPending}
            disabled={limit.isPending}
            onClick={save}
          >
            {tkw("form.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
