import { useCallback, useEffect, useRef, useState } from "react";
import type {
  PublicSetupStatus,
  SupportedLocale,
  ThemePreference,
  UserProfile,
} from "@domain/types";
import {
  detectInitialLocale,
  defaultLocalizer,
  persistLocale,
} from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import type { ModuleId } from "@core/registry/moduleRegistry";
import {
  applyThemePreference,
  loadSavedThemePreference,
  subscribeSystemThemeChange,
} from "@core/theme/themeStore";
import { apiFetch, onSessionLost } from "@app/apiClient";
import { AppAlerts } from "@app/AppAlerts";
import { AppShell } from "@app/AppShell";
import { extractCode, MODULE_PATHS, moduleFromPath } from "@app/routes";
import { useAccess } from "@app/useAccess";
import { useLiveRoom } from "@app/useLiveRoom";
import { useOpenLobby } from "@app/useOpenLobby";
import { useWakeCue } from "@app/useWakeCue";
import { AccessNotice } from "@modules/access/AccessNotice";
import { countPresent } from "@modules/countdown/cakeSlices";
import { PartyCakeCeremony } from "@modules/countdown/PartyCakeCeremony";
import { TvAccessPanel } from "@modules/access/TvAccessPanel";
import { VoicePrewarmPanel } from "@modules/setup/VoicePrewarmPanel";
import { FeedbackPage } from "@modules/feedback/FeedbackPage";
import { HostFeedbackPanel } from "@modules/feedback/HostFeedbackPanel";
import { HostInvitationsPanel } from "@modules/invitations/HostInvitationsPanel";
import { InvitationPage } from "@modules/invitations/InvitationPage";
import { GlobalMusicDock } from "@modules/music-player/GlobalMusicDock";
import { useSharedPlayer } from "@modules/music-player/useSharedPlayer";
import { PartyGamesPage } from "@modules/party-games/PartyGamesPage";
import { ArtworksPage } from "@modules/artworks/ArtworksPage";
import { PolaroidWallPage } from "@modules/photo-wall/PolaroidWallPage";
import { usePhotoWall } from "@modules/photo-wall/usePhotoWall";
import { PartyLobbyPage } from "@modules/rooms/PartyLobbyPage";
import { SetupWizardPage } from "@modules/setup/SetupWizardPage";
import { PlayerDirectoryProvider } from "@modules/party-games/components/PlayerAvatar";
import { ScreenPage } from "@modules/tv-stage/ScreenPage";
import { SpotifyPanel } from "@modules/setup/SpotifyPanel";
import { ScreenAccountPanel } from "@modules/setup/ScreenAccountPanel";
import { TvStagePage } from "@modules/tv-stage/TvStagePage";

export function App() {
  const [queryParams] = useState(() => new URLSearchParams(window.location.search));
  const [locale, setLocale] = useState<SupportedLocale>(() =>
    detectInitialLocale(queryParams.get("lang"))
  );
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadSavedThemePreference());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [setupStatus, setSetupStatus] = useState<PublicSetupStatus | null>(null);
  const [bootstrapLoaded, setBootstrapLoaded] = useState(false);
  const [bootError, setBootError] = useState<string | null>(() => queryParams.get("authError"));
  const [inviteCode, setInviteCode] = useState<string | null>(() =>
    extractCode(window.location.pathname, "invite")
  );
  /** Set when the page was opened through a room QR code. */
  const [joinCode] = useState<string | null>(() =>
    extractCode(window.location.pathname, "join")
  );
  const [activeModule, setActiveModule] = useState<ModuleId>(() =>
    moduleFromPath(window.location.pathname)
  );
  const [globalMusicPlaying, setGlobalMusicPlaying] = useState(false);
  const [openJamSignal, setOpenJamSignal] = useState(0);
  const [cakeReplay, setCakeReplay] = useState(0);
  const [cakePassed, setCakePassed] = useState(false);

  const player = useSharedPlayer({ user, locale });
  const live = useLiveRoom(user, joinCode);
  const roomCode = live.room?.code ?? null;
  const wall = usePhotoWall(roomCode, live.bus);
  const wake = useWakeCue(live.bus);
  const access = useAccess(user);
  // Until the server has answered, assume open: it enforces the hours anyway.
  const partyOpen = access?.partyOpen ?? true;
  const tvAllowed = user?.role === "host" || (access?.canUseTv ?? false);
  // Not until it is known that this is not the television, which may not see a player's view.
  const openLobby = useOpenLobby(user && access && !access.isScreen ? roomCode : null, live.bus);
  const wallReloadRef = useRef(wall.reload);
  wallReloadRef.current = wall.reload;
  useEffect(() => {
    if (access?.partyOpen || access?.canUseTv) wallReloadRef.current();
  }, [access?.partyOpen, access?.canUseTv]);
  const userRef = useRef(user);
  userRef.current = user;
  const present = countPresent(
    live.members.map((member) => member.userId),
    live.onlineIds
  );
  // Every phone in a room sees the cake being cut; the television has its own show.
  const cakeShow = Boolean(user && roomCode && access && !access.isScreen);

  useEffect(() => {
    persistLocale(locale);
  }, [locale]);

  useEffect(() => {
    applyThemePreference(themePref);
    return subscribeSystemThemeChange(
      () => themePref,
      () => {}
    );
  }, [themePref]);

  const loadBootstrap = useCallback(async () => {
    const [meRes, setupRes] = await Promise.all([
      apiFetch<{ authenticated: boolean; user: UserProfile | null }>("/api/auth/me"),
      apiFetch<PublicSetupStatus>("/api/setup/status"),
    ]);
    if (meRes.ok) {
      setUser(meRes.data.user);
      if (meRes.data.user?.preferredLocale) {
        setLocale(meRes.data.user.preferredLocale);
      }
    }
    if (setupRes.ok) {
      setSetupStatus(setupRes.data);
    }
    if (!meRes.ok) {
      setBootError(meRes.error.messageKey);
    }
    setBootstrapLoaded(true);
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Drop one-time query parameters and the join path once they have been read.
  useEffect(() => {
    if (queryParams.has("authError") || joinCode) {
      const path = joinCode
        ? user
          ? "/"
          : `/join/${joinCode}`
        : window.location.pathname;
      window.history.replaceState({}, "", path);
    }
  }, [queryParams, joinCode, user]);

  useEffect(
    () =>
      onSessionLost(() => {
        if (userRef.current) {
          setUser(null);
          setBootError("auth.sessionExpired");
        }
      }),
    []
  );

  // Back and forward move between pages without reloading the app.
  useEffect(() => {
    const handlePopState = () => {
      setInviteCode(extractCode(window.location.pathname, "invite"));
      setActiveModule(moduleFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleLocaleChange = async (next: SupportedLocale) => {
    setLocale(next);
    if (user) {
      await apiFetch("/api/auth/me/locale", {
        method: "PATCH",
        body: JSON.stringify({ locale: next }),
      });
    }
  };

  const handleStartSsoLogin = (targetInviteCode?: string) => {
    const returnTo = targetInviteCode
      ? `/invite/${targetInviteCode}`
      : joinCode
        ? `/join/${joinCode}`
        : MODULE_PATHS[activeModule];
    const params = new URLSearchParams({ lang: locale, returnTo });
    if (targetInviteCode) {
      params.set("invite", targetInviteCode);
    }
    window.location.assign(`/api/auth/login?${params.toString()}`);
  };

  const handleSignOut = async () => {
    const res = await apiFetch<{ postLogoutUrl: string }>("/api/auth/logout", {
      method: "POST",
    });
    setUser(null);
    if (res.ok && res.data.postLogoutUrl) {
      // The IdP end-session endpoint answers with raw JSON ("logged out") and never
      // redirects back, so end the IdP session in the background (credentialed,
      // opaque no-cors GET) and then render our own HTML signed-out page.
      try {
        await fetch(res.data.postLogoutUrl, {
          mode: "no-cors",
          credentials: "include",
          redirect: "follow",
        });
      } catch {
        // best effort: the local session is already destroyed
      }
    }
    window.location.assign("/signed-out");
  };

  const handleSelectModule = (id: ModuleId) => {
    setInviteCode(null);
    setActiveModule(id);
    if (window.location.pathname !== MODULE_PATHS[id]) {
      window.history.pushState({}, "", MODULE_PATHS[id]);
    }
  };

  const isInitialSetupActive =
    bootstrapLoaded &&
    !inviteCode &&
    Boolean(
      setupStatus &&
        !setupStatus.setupCompleted &&
        (!setupStatus.hasAnyUser || user?.role === "host")
    );

  /** Photo wall, games and TV all belong to a room. */
  const renderRoomGate = () => (
    <div className="party-container">
      <section className="party-card party-card--highlight">
        <h1 className="party-h1">{defaultLocalizer.t(locale, "rooms.gateTitle")}</h1>
        {live.status === "loading" ? (
          <p role="status">{defaultLocalizer.t(locale, "common.loading")}</p>
        ) : (
          <>
            <p className="party-banner" role="status">
              {defaultLocalizer.t(locale, "rooms.gateHint")}
            </p>
            <div className="party-row">
              <button
                type="button"
                className="party-btn party-btn--primary"
                onClick={() => handleSelectModule("lobby")}
              >
                {defaultLocalizer.t(locale, "rooms.gateButton")}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );

  const renderContent = () => {
    if (!bootstrapLoaded) {
      return (
        <section className="party-card" aria-busy="true">
          <p role="status">{defaultLocalizer.t(locale, "common.loading")}</p>
        </section>
      );
    }

    if (inviteCode) {
      return (
        <InvitationPage
          code={inviteCode}
          locale={locale}
          user={user}
          onStartSsoLogin={(code) => handleStartSsoLogin(code)}
          onEnterParty={() => handleSelectModule("lobby")}
        />
      );
    }

    if (isInitialSetupActive && setupStatus) {
      return (
        <SetupWizardPage
          locale={locale}
          mode="initial"
          currentStatus={setupStatus}
          onUpdated={setSetupStatus}
        />
      );
    }

    if (activeModule === "settings" && user?.role === "host" && setupStatus) {
      return (
        <div className="party-container">
          <SetupWizardPage
            locale={locale}
            mode="settings"
            currentStatus={setupStatus}
            onUpdated={setSetupStatus}
          />
          <TvAccessPanel locale={locale} />
          <ScreenAccountPanel locale={locale} />
          <SpotifyPanel locale={locale} />
          <VoicePrewarmPanel locale={locale} />
        </div>
      );
    }

    if (activeModule === "feedback" && user) {
      return user.role === "host" ? (
        <HostFeedbackPanel locale={locale} />
      ) : (
        <FeedbackPage locale={locale} />
      );
    }

    if (activeModule === "invitations" && user?.role === "host") {
      return <HostInvitationsPanel locale={locale} />;
    }

    if (user && activeModule !== "lobby") {
      const back = () => handleSelectModule("lobby");
      if (activeModule === "tv-stage" && !tvAllowed) {
        return <AccessNotice locale={locale} kind="tvForbidden" access={access} onBack={back} />;
      }
      if ((activeModule === "photo-wall" || activeModule === "party-games") && !partyOpen) {
        // The living-room screen's operators still see the wall while it is shut for guests.
        if (!(activeModule === "photo-wall" && tvAllowed)) {
          return <AccessNotice locale={locale} kind="partyClosed" access={access} onBack={back} />;
        }
      }
      if (!roomCode) {
        return renderRoomGate();
      }
      if (activeModule === "photo-wall") {
        return (
          <PolaroidWallPage
            key={roomCode}
            locale={locale}
            user={user}
            roomCode={roomCode}
            wall={wall}
          />
        );
      }
      if (activeModule === "party-games") {
        return (
          <PlayerDirectoryProvider members={live.members} onlineIds={live.onlineIds}>
          <PartyGamesPage
            key={roomCode}
            locale={locale}
            user={user}
            roomCode={roomCode}
            bus={live.bus}
            onlineIds={live.onlineIds}
            wake={wake}
            externalMusicPlaying={globalMusicPlaying}
            onLocaleChange={(next) => void handleLocaleChange(next)}
            onOpenArtworks={() => handleSelectModule("artworks")}
            screenSpeaking={player.screen?.speaking ?? false}
          />
          </PlayerDirectoryProvider>
        );
      }
      if (activeModule === "artworks") {
        return (
          <ArtworksPage
            key={roomCode}
            locale={locale}
            roomCode={roomCode}
            bus={live.bus}
            onBackToGames={() => handleSelectModule("party-games")}
          />
        );
      }
      if (activeModule === "tv-stage") {
        return (
          <TvStagePage
            key={roomCode}
            locale={locale}
            user={user}
            roomCode={roomCode}
            bus={live.bus}
            wall={wall}
            player={player}
            onOpenJam={() => setOpenJamSignal((s) => s + 1)}
            present={present}
          />
        );
      }
    }

    return (
      <PartyLobbyPage
        locale={locale}
        user={user}
        roomCreationPolicy={setupStatus?.roomCreationPolicy ?? "admin_only"}
        onStartSsoLogin={() => handleStartSsoLogin()}
        live={live}
        wall={wall}
        canUseDanmu={partyOpen || tvAllowed}
        onReplayCake={cakeShow && cakePassed ? () => setCakeReplay((n) => n + 1) : undefined}
      />
    );
  };

  // The television's account gets the show and nothing else.
  if (user && access?.isScreen) {
    return (
      <ScreenPage live={live} wall={wall} player={player} onSignOut={() => void handleSignOut()} />
    );
  }

  return (
    <AppShell
      locale={locale}
      onLocaleChange={(next) => void handleLocaleChange(next)}
      themePref={themePref}
      onThemeChange={setThemePref}
      user={user}
      activeModule={activeModule}
      onSelectModule={handleSelectModule}
      onStartLogin={() => handleStartSsoLogin(inviteCode ?? undefined)}
      onSignOut={() => void handleSignOut()}
      sidebarLocked={isInitialSetupActive}
      disconnected={Boolean(roomCode) && live.wsState !== "connected"}
      hiddenModules={tvAllowed ? [] : ["tv-stage"]}
      notice={
        <>
          {bootError ? (
            <p className="party-banner party-banner--error" role="alert">
              {errorText(locale, { messageKey: bootError })}
            </p>
          ) : null}
          <AppAlerts
            locale={locale}
            disconnected={Boolean(roomCode) && live.wsState !== "connected"}
            onGamesPage={activeModule === "party-games" && !inviteCode}
            wake={wake}
            lobby={openLobby.lobby}
            onDismissLobby={openLobby.dismiss}
            onOpenGames={() => handleSelectModule("party-games")}
          />
          {cakeShow ? (
            <PartyCakeCeremony
              locale={locale}
              bus={live.bus}
              present={present}
              replaySignal={cakeReplay}
              onPassedChange={setCakePassed}
            />
          ) : null}
        </>
      }
      floatingDock={
        <GlobalMusicDock
          locale={locale}
          disabled={isInitialSetupActive}
          onPlayingChange={setGlobalMusicPlaying}
          player={player}
          openJamSignal={openJamSignal}
        />
      }
    >
      {renderContent()}
    </AppShell>
  );
}
