import type { ReactNode } from "react";
import type { SupportedLocale, ThemePreference, UserProfile } from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { getRegisteredModules, type ModuleId } from "@core/registry/moduleRegistry";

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
  demoBar?: ReactNode;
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
  demoBar,
  floatingDock,
  children,
}: AppShellProps) {
  const modules = getRegisteredModules(user?.role ?? null);

  return (
    <div className="party-shell">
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
          <span className="party-led" aria-hidden="true" />
          {user ? (
            <span className="party-badge party-mono">
              {defaultLocalizer.t(locale, "auth.signedInAs", { name: user.displayName })}
            </span>
          ) : null}
        </div>

        <div className="party-topbar__controls">
          <label htmlFor="global-locale-select" className="party-label">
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

          <label htmlFor="global-theme-select" className="party-label">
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
                <span>
                  <span className="party-mono party-nav-btn__idx">
                    {String(idx + 1).padStart(2, "0")}
                  </span>{" "}
                  {defaultLocalizer.t(locale, mod.navLabelKey)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="party-main">
        {demoBar}
        {children}
      </main>

      {floatingDock}
    </div>
  );
}
