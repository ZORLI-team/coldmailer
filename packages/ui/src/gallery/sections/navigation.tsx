import { Nav, NavItem } from "../../components/nav-item.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/tabs.tsx";
import { GallerySection, type SectionProps } from "./section.tsx";

export function NavigationSection({ prefix }: SectionProps) {
  return (
    <>
      <GallerySection title="NavItem">
        <div className="ce-ui-gallery__nav">
          <Nav label={`Main (${prefix})`}>
            <NavItem href="#inbox" icon="inbox" label="Inbox" count={6} current />
            <NavItem href="#review" icon="review" label="Review" count={18} />
            <NavItem href="#companies" icon="companies" label="Companies" />
            <NavItem href="#campaigns" icon="campaigns" label="Campaigns" />
            <NavItem href="#personas" icon="personas" label="Personas" />
            <NavItem href="#mailboxes" icon="mailboxes" label="Mailboxes" />
            <NavItem href="#results" icon="results" label="Results" />
          </Nav>
        </div>
      </GallerySection>
      <GallerySection title="Tabs">
        <Tabs defaultValue="overview">
          <TabsList aria-label="Company">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="people">People</TabsTrigger>
            <TabsTrigger value="threads">Threads</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">About 40 people. Persona: Agency finance lead.</TabsContent>
          <TabsContent value="people">Priya Raman, Finance lead.</TabsContent>
          <TabsContent value="threads">2 threads, 1 waiting for a reply.</TabsContent>
        </Tabs>
      </GallerySection>
    </>
  );
}
