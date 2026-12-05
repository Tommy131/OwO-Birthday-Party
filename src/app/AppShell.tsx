import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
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

/** Keep in step with the `max-width: 649px` shell breakpoint in app.css. */
const MOBILE_QUERY = "(max-width: 649px)";
/** More pages than this on a phone: the rest move behind a "More" button. */
const MOBILE_NAV_MAX = 5;

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

function MoreIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="19" cy="12" r="1.2" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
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
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const topbarRef = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);

  const collapseNav = isMobile && modules.length > MOBILE_NAV_MAX;
  const primaryModules = collapseNav ? modules.slice(0, MOBILE_NAV_MAX - 1) : modules;
  const overflowModules = collapseNav ? modules.slice(MOBILE_NAV_MAX - 1) : [];
  const overflowActive = overflowModules.some((mod) => mod.id === activeModule);
  // The bar folds itself away by its own width (container query in app.css), so no breakpoint here.
  const menuVisible = menuOpen;
  const moreVisible = collapseNav && moreOpen && !sidebarLocked;
  // A phone bar that leads nowhere only covers the page: during first-run setup it is locked, and a
  // signed-out visitor has the one destination they are already on.
  const showNav =
    !isMobile || (!sidebarLocked && (modules.length > 1 || activeModule !== modules[0]?.id));

  // Popovers close on Escape (focus returns to their button) and on a press outside them.
  useEffect(() => {
    if (!menuVisible && !moreVisible) {
      return;
    }
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key !== "Escape") return;
      if (menuVisible) {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
      if (moreVisible) {
        setMoreOpen(false);
        moreBtnRef.current?.focus();
      }
    };
    const onPress = (evt: PointerEvent) => {
      const target = evt.target as Node;
      if (menuVisible && !topbarRef.current?.contains(target)) setMenuOpen(false);
      if (moreVisible && !navRef.current?.contains(target)) setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress);
    };
  }, [menuVisible, moreVisible]);

  const renderNavButton = (mod: (typeof modules)[number], idx: number, inSheet: boolean) => (
    <button
      type="button"
      className={`party-nav-btn ${inSheet ? "party-nav-btn--sheet" : ""}`}
      disabled={sidebarLocked}
      tabIndex={sidebarLocked ? -1 : undefined}
      aria-current={!sidebarLocked && activeModule === mod.id ? "page" : undefined}
      onClick={() => {
        if (!sidebarLocked) {
          setMoreOpen(false);
          onSelectModule(mod.id);
        }
      }}
    >
      <span className="party-nav-btn__inner">
        <span className="party-nav-btn__icon">
          <ModuleNavIcon id={mod.id} />
        </span>
        <span className="party-mono party-nav-btn__idx" aria-hidden="true">
          {String(idx + 1).padStart(2, "0")}
        </span>
        <span className="party-nav-btn__text">{defaultLocalizer.t(locale, mod.navLabelKey)}</span>
      </span>
    </button>
  );

  return (
    <div className="party-shell">
      <PartyIntroStage />
      {/* Industrial drafting grid + ambient refractive glow layers behind glass */}
      <div className="party-ambient-mesh" aria-hidden="true" />
      <div className="party-ambient-orb party-ambient-orb--primary" aria-hidden="true" />
      <div className="party-ambient-orb party-ambient-orb--amber" aria-hidden="true" />

      <header className="party-topbar" ref={topbarRef}>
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
            <span
              className="party-badge party-mono"
              title={defaultLocalizer.t(locale, "auth.signedInAs", { name: user.displayName })}
            >
              {/* A phone has room for the name only. */}
              {isMobile
                ? user.displayName
                : defaultLocalizer.t(locale, "auth.signedInAs", { name: user.displayName })}
            </span>
          ) : null}
        </div>

        <button
          ref={menuBtnRef}
          type="button"
          className="party-btn party-topbar__menu-btn"
          aria-expanded={menuVisible}
          aria-controls="party-topbar-controls"
          aria-label={defaultLocalizer.t(locale, "topbar.menu")}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MenuIcon />
        </button>

        <div
          id="party-topbar-controls"
          className={`party-topbar__controls ${menuVisible ? "party-topbar__controls--open" : ""}`}
        >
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

      {showNav ? (
      <nav
        ref={navRef}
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
          {primaryModules.map((mod, idx) => (
            <li key={mod.id}>{renderNavButton(mod, idx, false)}</li>
          ))}
          {collapseNav ? (
            <li>
              <button
                ref={moreBtnRef}
                type="button"
                className="party-nav-btn"
                disabled={sidebarLocked}
                tabIndex={sidebarLocked ? -1 : undefined}
                aria-expanded={moreVisible}
                aria-controls="party-more-sheet"
                aria-current={!sidebarLocked && overflowActive ? "page" : undefined}
                onClick={() => setMoreOpen((open) => !open)}
              >
                <span className="party-nav-btn__inner">
                  <span className="party-nav-btn__icon">
                    <MoreIcon />
                  </span>
                  <span className="party-nav-btn__text">{defaultLocalizer.t(locale, "nav.more")}</span>
                </span>
              </button>
            </li>
          ) : null}
        </ul>
        {moreVisible ? (
          <ul
            id="party-more-sheet"
            className="party-more-sheet"
            aria-label={defaultLocalizer.t(locale, "nav.moreLabel")}
          >
            {overflowModules.map((mod, idx) => (
              <li key={mod.id}>{renderNavButton(mod, primaryModules.length + idx, true)}</li>
            ))}
          </ul>
        ) : null}
      </nav>
      ) : null}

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
