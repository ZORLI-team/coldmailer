import { Button } from "../../components/button.tsx";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "../../components/command.tsx";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "../../components/dialog.tsx";
import { Field } from "../../components/field.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/popover.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/select.tsx";
import { Sheet, SheetContent, SheetTrigger } from "../../components/sheet.tsx";
import { StatusChip } from "../../components/status-chip.tsx";
import { Icon } from "../../icons/index.ts";
import { useState } from "react";
import { GallerySection, type SectionProps } from "./section.tsx";

/** A Select inside an overlay: its list must open above the overlay. */
function MailboxSelect({ label, value }: { label: string; value: "sam" | "alex" }) {
  return (
    <Field label={label}>
      {(control) => (
        <Select defaultValue={value}>
          <SelectTrigger {...control}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sam">sam@trybrightside.co</SelectItem>
            <SelectItem value="alex">alex@trybrightside.co</SelectItem>
            <SelectItem value="jo">jo@trybrightside.co</SelectItem>
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export function OverlaysSection({ prefix }: SectionProps) {
  const [palette, setPalette] = useState(false);
  return (
    <GallerySection title="Dialog, Drawer, Popover and CommandPalette">
      <div className="ce-ui-gallery__row" data-gallery-overlays={prefix}>
        <Dialog>
          <DialogTrigger asChild>
            <Button>Remove mailbox</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogBody>
              <DialogTitle>Remove sam@trybrightside.co?</DialogTitle>
              <DialogDescription>
                Its threads stay readable. 12 contacts mid-sequence move to the mailbox you pick.
              </DialogDescription>
              <MailboxSelect label="Move contacts to" value="alex" />
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button>Keep mailbox</Button>
              </DialogClose>
              <Button variant="caution">Remove mailbox</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Sheet>
          <SheetTrigger asChild>
            <Button>Open company</Button>
          </SheetTrigger>
          <SheetContent
            title="Copperleaf Digital"
            closeLabel="Close"
            description="Company details"
            footer={<Button>Open company page</Button>}
          >
            <StatusChip tone="positive">Interested</StatusChip>
            <p className="ui-body">Match 84 of 100. About 40 people.</p>
            <MailboxSelect label="Send from" value="sam" />
          </SheetContent>
        </Sheet>
        <Popover>
          <PopoverTrigger asChild>
            <Button>Fit score</Button>
          </PopoverTrigger>
          <PopoverContent>
            <p className="ui-small">84 of 100: agency, 40 people, hiring for billing.</p>
          </PopoverContent>
        </Popover>
        <Button
          onClick={() => {
            setPalette(true);
          }}
        >
          <Icon name="search" />
          Search
        </Button>
        <CommandDialog
          open={palette}
          onOpenChange={setPalette}
          title="Search and run actions"
          description="Type to find a company, a thread or an action."
        >
          <CommandInput placeholder="Search companies, threads and actions" />
          <CommandList>
            <CommandEmpty>Nothing matches. Try a company name.</CommandEmpty>
            <CommandGroup heading="Actions">
              <CommandItem>
                <Icon name="pauseSending" />
                Pause all sending
                <CommandShortcut>P</CommandShortcut>
              </CommandItem>
              <CommandItem>
                <Icon name="companies" />
                Open Copperleaf Digital
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </CommandDialog>
      </div>
    </GallerySection>
  );
}
