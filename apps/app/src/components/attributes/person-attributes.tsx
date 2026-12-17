/**
 * A person's attributes in the company's People (CR-127): the values set
 * on them, one line each, and Attributes, which opens every contact
 * attribute to set, change or clear.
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
} from "@ce/ui";
import { useState } from "react";
import { t } from "../../messages/index.ts";
import { AttributeValues } from "./attribute-values.tsx";
import { useAttributeStyles } from "../../styles/screens/attributes.ts";
import { atw } from "./messages.ts";
import type { AttributeValue } from "./queries.ts";
import { shownValue } from "./value-dialog.tsx";

export interface PersonAttributesProps {
  contactId: string;
  name: string;
  /** The values set on them, from the company's account. */
  values: readonly AttributeValue[];
}

export function PersonAttributes({ contactId, name, values }: PersonAttributesProps) {
  useAttributeStyles();
  const [open, setOpen] = useState(false);
  return (
    <>
      {values.map((item) => (
        <span key={item.attributeId} className="ui-small ce-attributes__line">
          {`${item.title}: ${shownValue(item)}`}
        </span>
      ))}
      <span>
        <Button
          size="sm"
          variant="quiet"
          aria-label={atw("attributes.personLabel", { name })}
          onClick={() => {
            setOpen(true);
          }}
        >
          {atw("attributes.person")}
        </Button>
      </span>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent>
            <DialogBody>
              <DialogTitle>{atw("attributes.personLabel", { name })}</DialogTitle>
              <DialogDescription>{atw("attributes.personText")}</DialogDescription>
              <AttributeValues target="contact" entityId={contactId} stacked />
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button">{t("app.close")}</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
