import { Button } from "../../components/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../components/dropdown-menu.tsx";
import { FilterPill, FilterPillRow } from "../../components/filter-pill.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../components/tooltip.tsx";
import { Icon } from "../../icons/index.ts";
import { GallerySection, type SectionProps } from "./section.tsx";

export function ActionsSection({ prefix }: SectionProps) {
  return (
    <>
      <GallerySection title="Button">
        <div className="ce-ui-gallery__row">
          <Button variant="primary">Approve and enrol</Button>
          <Button>Edit draft</Button>
          <Button variant="quiet">Snooze</Button>
          <Button variant="add">
            <Icon name="add" />
            Add a step
          </Button>
          <Button variant="caution">Reconnect</Button>
          <Button size="sm">Skip</Button>
          <Button variant="primary" size="lg">
            Deploy to Cloudflare
          </Button>
          <Button disabled>Send reply</Button>
          <Button variant="primary" busy>
            Sending reply
          </Button>
          <Button asChild>
            <a href={`#${prefix}-letter`}>Open draft</a>
          </Button>
          <Button variant="caution">
            <Icon name="pauseSending" />
            Pause all sending
          </Button>
        </div>
      </GallerySection>
      <GallerySection title="FilterPill">
        <FilterPillRow aria-label="Inbox views">
          <FilterPill pressed count={6}>
            Needs reply
          </FilterPill>
          <FilterPill pressed={false} count={2}>
            Interested
          </FilterPill>
          <FilterPill pressed={false} count={0}>
            Not now
          </FilterPill>
        </FilterPillRow>
      </GallerySection>
      <GallerySection title="Menu and tooltip">
        <div className="ce-ui-gallery__row">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>
                More actions
                <Icon name="openMenu" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem>
                <Icon name="snooze" />
                Snooze
                <DropdownMenuHint>S</DropdownMenuHint>
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Icon name="export" />
                Export thread
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem danger>Remove from campaign</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="quiet" aria-label="Notifications">
                <Icon name="notifications" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Notifications</TooltipContent>
          </Tooltip>
        </div>
      </GallerySection>
    </>
  );
}
