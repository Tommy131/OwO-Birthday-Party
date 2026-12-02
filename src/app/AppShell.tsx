import type { ReactNode } from "react";
import type { SupportedLocale, ThemePreference, UserProfile } from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { getRegisteredModules, type ModuleId } from "@core/registry/moduleRegistry";
import { PartyIntroStage } from "./PartyIntroStage";

function ModuleNavIcon({ id }: { id: ModuleId }) {
  switch (id) {
    case "lobby":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5" />
          <path d="M9.5 20v-5h5v5" />
        </svg>
      );
    case "photo-wall":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="1.5" />
          <path d="m21 15-4.5-4.5L7 20" />
        </svg>
      );
    case "party-games":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="6" width="20" height="12" rx="4" />
          <path d="M6 12h4M8 10v4M15.5 10.5h.01M18 13.5h.01" />
        </svg>
      );
    case "artworks":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 19l7-7 3 3-7 7-3-3z" />
          <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
          <path d="M2 2l7.586 7.586" />
          <circle cx="11" cy="11" r="2" />
        </svg>
      );
    case "tv-stage":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="4" width="20" height="14" rx="2" />
          <path d="M8 21h8M12 18v3" />
        </svg>
      );
    case "feedback":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
          <path d="M9 10h6M9 13.5h4" />
        </svg>
      );
    case "invitations":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
      );
    case "settings":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.6 1.6 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.82-.33 1.6 1.6 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.6 1.6 0 0 0-1-1.51 1.6 1.6 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.6 1.6 0 0 0 .33-1.82 1.6 1.6 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.6 1.6 0 0 0 1.51-1 1.6 1.6 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.6 1.6 0 0 0 1.82.33H9a1.6 1.6 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.6 1.6 0 0 0 1 1.51 1.6 1.6 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.6 1.6 0 0 0-.33 1.82V9c.26.6.79 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.6 1.6 0 0 0-1.51 1Z" />
        </svg>
      );
  }
}

interface AppShellProps {
  locale: SupportedLocale;
  onLocaleChange: (locale: SupportedLocale) => void;
  themePref: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
  user: UserProfile | null;
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onStartLogin: () => void;
  onSignOut: () => void;
  sidebarLocked?: boolean | undefined;
  /** Pages this user may not open: left out of the navigation. */
  hiddenModules?: ModuleId[] | undefined;
  /** The live connection to the party room is down. */
  disconnected?: boolean | undefined;
  /** App-wide message above the current page. */
  notice?: ReactNode;
  floatingDock?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  locale,
  onLocaleChange,
  themePref,
  onThemeChange,
  user,
  activeModule,
  onSelectModule,
  onStartLogin,
  onSignOut,
  sidebarLocked = false,
  disconnected = false,
  hiddenModules = [],
  notice,
  floatingDock,
  children,
}: AppShellProps) {
  const modules = getRegisteredModules(user?.role ?? null).filter(
    (mod) => !hiddenModules.includes(mod.id)
  );

  return (
    <div className="party-shell">
      <PartyIntroStage />
      {/* Industrial drafting grid + ambient refractive glow layers behind glass */}
      <div className="party-ambient-mesh" aria-hidden="true" />
      <div className="party-ambient-orb party-ambient-orb--primary" aria-hidden="true" />
      <div className="party-ambient-orb party-ambient-orb--amber" aria-hidden="true" />

      <header className="party-topbar">
        <div className="party-topbar__brand">
          <span className="party-emblem party-mono" aria-hidden="true">
            OWO
          </span>
          <strong>{defaultLocalizer.t(locale, "app.title")}</strong>
          <span
            className={`party-led ${disconnected ? "party-led--off" : ""}`}
            aria-hidden="true"
          />
          {user ? (
            <span className="party-badge party-mono">
              {defaultLocalizer.t(locale, "auth.signedInAs", { name: user.displayName })}
            </span>
          ) : null}
        </div>

        <div className="party-topbar__controls">
          <label htmlFor="global-locale-select" className="party-label party-topbar__label">
            {defaultLocalizer.t(locale, "common.language")}
          </label>
          <select
            id="global-locale-select"
            className="party-select"
            style={{ width: "auto" }}
            value={locale}
            onChange={(e) => onLocaleChange(e.target.value as SupportedLocale)}
          >
            {SUPPORTED_LOCALES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.nativeLabel}
              </option>
            ))}
          </select>

          <label htmlFor="global-theme-select" className="party-label party-topbar__label">
            {defaultLocalizer.t(locale, "theme.label")}
          </label>
          <select
            id="global-theme-select"
            className="party-select"
            style={{ width: "auto" }}
            value={themePref}
            onChange={(e) => onThemeChange(e.target.value as ThemePreference)}
          >
            <option value="system">{defaultLocalizer.t(locale, "theme.system")}</option>
            <option value="light">{defaultLocalizer.t(locale, "theme.light")}</option>
            <option value="dark">{defaultLocalizer.t(locale, "theme.dark")}</option>
          </select>

          {user ? (
            <button type="button" className="party-btn" onClick={onSignOut}>
              {defaultLocalizer.t(locale, "auth.signOut")}
            </button>
          ) : (
            <button type="button" className="party-btn party-btn--primary" onClick={onStartLogin}>
              {defaultLocalizer.t(locale, "auth.signInSso")}
            </button>
          )}
        </div>
      </header>

      <nav
        className={`party-sidebar ${sidebarLocked ? "party-sidebar--locked" : ""}`}
        aria-label={defaultLocalizer.t(locale, "app.title")}
        aria-disabled={sidebarLocked ? "true" : undefined}
      >
        <p className="party-sidebar__title">{defaultLocalizer.t(locale, "app.title")}</p>
        {sidebarLocked ? (
          <p className="party-sidebar__lock-note" role="status">
            {defaultLocalizer.t(locale, "setup.sidebarLockedHint")}
          </p>
        ) : null}
        <ul className="party-nav-list">
          {modules.map((mod, idx) => (
            <li key={mod.id}>
              <button
                type="button"
                className="party-nav-btn"
                disabled={sidebarLocked}
                tabIndex={sidebarLocked ? -1 : undefined}
                aria-current={!sidebarLocked && activeModule === mod.id ? "page" : undefined}
                onClick={() => {
                  if (!sidebarLocked) {
                    onSelectModule(mod.id);
                  }
                }}
              >
                <span className="party-nav-btn__inner">
                  <span className="party-nav-btn__icon">
                    <ModuleNavIcon id={mod.id} />
                  </span>
                  <span className="party-mono party-nav-btn__idx">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="party-nav-btn__text">
                    {defaultLocalizer.t(locale, mod.navLabelKey)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="party-main">
        {notice}
        <div key={activeModule} className="party-view-transition">
          {children}
        </div>
      </main>

      {floatingDock}
    </div>
  );
}
