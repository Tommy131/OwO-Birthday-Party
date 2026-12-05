import type { ReactNode } from "react";

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** The page's own controls, beside the title. */
  actions?: ReactNode;
  /** Page-wide messages that belong with the title. */
  children?: ReactNode;
}

/** The card every page opens with: its one `h1`, a line of context and the page actions. */
export function PageHeader({ title, subtitle, actions, children }: PageHeaderProps) {
  return (
    <section className="party-card party-card--highlight page-header">
      <div className="page-header__row">
        <div className="page-header__title">
          <h1 className="party-h1">{title}</h1>
          {subtitle ? <p className="party-muted">{subtitle}</p> : null}
        </div>
        {actions ? <div className="party-row page-header__actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
