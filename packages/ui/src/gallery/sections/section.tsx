import type { ReactNode } from "react";

export interface SectionProps {
  /** Keeps ids unique when the gallery shows each theme on one page. */
  prefix: string;
}

export function GallerySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ce-ui-gallery__section">
      <h3 className="ui-heading">{title}</h3>
      {children}
    </section>
  );
}
