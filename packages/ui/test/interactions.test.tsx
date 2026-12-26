import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  DataTable,
  DataTableColumnHeader,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  FileDrop,
  Label,
  Meter,
  Sheet,
  SheetContent,
  type ColumnDef,
} from "../src/index.ts";
import { Gallery } from "../src/gallery/index.ts";

interface Row {
  id: string;
  name: string;
}

const rows: Row[] = ["Copperleaf", "Northwind", "Brightside"].map((name) => ({
  id: name.toLowerCase(),
  name,
}));
const columns: ColumnDef<Row>[] = [
  {
    accessorKey: "name",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Company" />,
  },
];
const labels = {
  caption: "Companies",
  selectAll: "Select all",
  selectRow: (id: string) => `Select ${id}`,
  pagination: {
    region: "Pages",
    previous: "Previous",
    next: "Next",
    status: (first: number, last: number, total: number) => `${first} to ${last} of ${total}`,
  },
};

describe("DataTable", () => {
  it("AC-F014-3 sorts one column, pages, and swaps the toolbar for the bulk bar", async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        labels={labels}
        pageSize={2}
        selectable
        toolbar={() => <div>Toolbar</div>}
        bulkActions={(selected) => <div>{`${selected.length} selected`}</div>}
      />,
    );
    const header = screen.getByRole("columnheader", { name: "Company" });
    expect(header.getAttribute("aria-sort")).toBe("none");
    await user.click(screen.getByRole("button", { name: "Company" }));
    expect(header.getAttribute("aria-sort")).toBe("ascending");
    await user.click(screen.getByRole("button", { name: /Company/ }));
    expect(header.getAttribute("aria-sort")).toBe("descending");
    expect(screen.getByText("1 to 2 of 3")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("3 to 3 of 3")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("Toolbar")).toBeDefined();
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByText("2 selected")).toBeDefined();
    expect(screen.queryByText("Toolbar")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Select northwind" }));
    expect(screen.getByText("1 selected")).toBeDefined();
  });

  it("CL-UI-04 shows skeleton rows while loading and the empty state when there is nothing", () => {
    const { container, rerender } = render(
      <DataTable
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        labels={labels}
        pageSize={2}
        loading
      />,
    );
    expect(container.querySelectorAll(".ce-skeleton")).toHaveLength(3);
    expect(container.querySelector("[aria-busy=true]")).not.toBeNull();
    rerender(
      <DataTable
        columns={columns}
        data={[]}
        getRowId={(row) => row.id}
        labels={labels}
        pageSize={2}
        empty={<EmptyState title="No companies yet" />}
      />,
    );
    expect(screen.getByRole("heading", { name: "No companies yet" })).toBeDefined();
  });
});

describe("overlays and inputs", () => {
  it("opens a dialog with its title and description, and closes on Escape", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger>Remove mailbox</DialogTrigger>
        <DialogContent>
          <DialogBody>
            <DialogTitle>Remove sam@trybrightside.example?</DialogTitle>
            <DialogDescription>Its threads stay readable.</DialogDescription>
          </DialogBody>
          <DialogFooter>Actions</DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "Remove mailbox" }));
    const dialog = screen.getByRole("dialog", { name: "Remove sam@trybrightside.example?" });
    expect(dialog.className).toContain("ce-dialog");
    expect(within(dialog).getByText("Its threads stay readable.").className).toBe(
      "ce-dialog__text",
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CR-139 gives focus back to what opened a dialog that has no trigger", async () => {
    const user = userEvent.setup();
    function Opener() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Rename view
          </button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogBody>
                <DialogTitle>Rename the view</DialogTitle>
              </DialogBody>
            </DialogContent>
          </Dialog>
        </>
      );
    }
    render(<Opener />);
    const button = screen.getByRole("button", { name: "Rename view" });
    await user.click(button);
    expect(screen.getByRole("dialog", { name: "Rename the view" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
  });

  it("filters the command palette as people type", async () => {
    const user = userEvent.setup();
    render(
      <CommandDialog open title="Search and run actions" description="Type to find anything.">
        <CommandInput placeholder="Search" />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Actions">
            <CommandItem>Pause all sending</CommandItem>
          </CommandGroup>
          <CommandSeparator />
        </CommandList>
      </CommandDialog>,
    );
    expect(screen.getByRole("option", { name: "Pause all sending" })).toBeDefined();
    await user.type(screen.getByPlaceholderText("Search"), "zzz");
    expect(screen.getByText("Nothing matches.")).toBeDefined();
  });

  it("FileDrop takes dropped and chosen files", async () => {
    const onFiles = vi.fn();
    const user = userEvent.setup();
    const { container } = render(
      <FileDrop
        purpose="Import companies"
        hint="CSV, up to 5,000 rows."
        chooseLabel="Choose a CSV file"
        onFiles={onFiles}
      />,
    );
    const zone = container.querySelector(".ce-filedrop");
    const file = new File(["domain\nexample.com"], "companies.csv", { type: "text/csv" });
    if (!zone) throw new Error("no drop zone");
    fireEvent.dragOver(zone, { dataTransfer: { files: [file] } });
    expect(zone.className).toContain("ce-filedrop--over");
    fireEvent.dragLeave(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(onFiles).toHaveBeenCalledWith([file]);
    const input = container.querySelector<HTMLInputElement>("input[type=file]");
    if (!input) throw new Error("no file input");
    await user.click(screen.getByRole("button", { name: "Choose a CSV file" }));
    await user.upload(input, file);
    expect(onFiles).toHaveBeenCalledTimes(2);
  });

  it("labels and meters name what they measure", () => {
    render(
      <>
        <Label htmlFor="x">Daily limit</Label>
        <input id="x" />
        <Meter value={18} max={30} label="Sent today" />
      </>,
    );
    expect(screen.getByLabelText("Daily limit")).toBeDefined();
    expect(screen.getByRole("meter", { name: "Sent today" }).getAttribute("aria-valuenow")).toBe(
      "18",
    );
  });

  it("the gallery's controls respond: segmented levels, rows, toasts", async () => {
    const user = userEvent.setup();
    render(<Gallery show={["light"]} />);
    await user.click(screen.getByRole("radio", { name: "Autopilot" }));
    expect(screen.getByRole("radio", { name: "Autopilot" })).toHaveProperty("checked", true);
    await user.click(screen.getByRole("button", { name: /Northwind Studio/ }));
    expect(
      screen.getByRole("button", { name: /Northwind Studio/ }).getAttribute("aria-current"),
    ).toBe("true");
    await user.click(screen.getByRole("button", { name: "Approve reply" }));
    expect(await screen.findByText("Reply approved")).toBeDefined();
  });
});

describe("Sheet", () => {
  it("CR-227 opened without a trigger, it gives focus back to what opened it", async () => {
    function Row() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Open the task
          </button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent title="Task" closeLabel="Close">
              Text
            </SheetContent>
          </Sheet>
        </>
      );
    }
    render(<Row />);
    const opener = screen.getByRole("button", { name: "Open the task" });
    await userEvent.click(opener);
    await userEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });
});
