/**
 * One deployment section (T-087): its title and what it is, what is saved
 * now, how to change it, and its test.
 */
import type { ReactNode } from "react";

export interface SectionProps {
  id: string;
  title: string;
  text: string;
  children: ReactNode;
}

export function Section({ id, title, text, children }: SectionProps) {
  return (
    <section className="ce-app-settings ce-deployment__section" aria-labelledby={id}>
      <h2 id={id} className="ui-title">
        {title}
      </h2>
      <p className="ui-body">{text}</p>
      {children}
    </section>
  );
}
