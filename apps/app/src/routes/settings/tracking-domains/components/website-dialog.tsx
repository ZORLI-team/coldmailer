/**
 * Where a tracking domain's home page sends visitors (CR-145, audit finding
 * R4; F-045): the company's website, or left empty, the hostname's parent
 * domain. Changing it was reachable only over the API and MCP
 * (`PATCH /v1/tracking-domains/{id}`).
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { TrackingChanges, TrackingDomain } from "../queries.ts";
import { tdw } from "./messages.ts";

export interface WebsiteDialogProps {
  domain: TrackingDomain | null;
  update: TrackingChanges["update"];
  onClose: () => void;
}

function WebsiteForm({ domain, update, onClose }: WebsiteDialogProps & { domain: TrackingDomain }) {
  const [website, setWebsite] = useState(domain.websiteUrl);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const trimmed = website.trim();
    update.mutate(
      { path: { id: domain.id }, body: { websiteUrl: trimmed === "" ? null : trimmed } },
      {
        onSuccess: () => {
          toast(tdw("trackingDomains.websiteSaved", { hostname: domain.hostname }));
          onClose();
        },
      },
    );
  };
  return (
    <form
      onSubmit={submit}
      aria-label={tdw("trackingDomains.websiteTitle", { hostname: domain.hostname })}
    >
      <DialogBody>
        <DialogTitle>
          {tdw("trackingDomains.websiteTitle", { hostname: domain.hostname })}
        </DialogTitle>
        <DialogDescription>{tdw("trackingDomains.websiteText")}</DialogDescription>
        <Field label={tdw("trackingDomains.websiteField")}>
          <Input
            type="url"
            value={website}
            onChange={(event) => {
              setWebsite(event.target.value);
            }}
          />
        </Field>
        <ApiProblem area="trackingDomains" error={update.error} />
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button>{tdw("trackingDomains.websiteCancel")}</Button>
        </DialogClose>
        <Button type="submit" variant="primary" busy={update.isPending}>
          {tdw("trackingDomains.websiteSave")}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function WebsiteDialog({ domain, update, onClose }: WebsiteDialogProps) {
  return (
    <Dialog
      open={domain !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        {domain === null ? null : (
          <WebsiteForm key={domain.id} domain={domain} update={update} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}
