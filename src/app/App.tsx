import { useCallback, useEffect, useState } from "react";
import type {
  DanmuMessage,
  HostInvitationItem,
  PolaroidPhotoItem,
  PolaroidReactionType,
  PublicInvitation,
  PublicSetupStatus,
  RoomInfo,
  RoomMember,
  RsvpRecord,
  RsvpStatus,
  SupportedLocale,
  ThemePreference,
  UserProfile,
} from "@domain/types";
import {
  detectInitialLocale,
  defaultLocalizer,
  persistLocale,
} from "@core/i18n/localizer";
import type { ModuleId } from "@core/registry/moduleRegistry";
import {
  applyThemePreference,
  loadSavedThemePreference,
  subscribeSystemThemeChange,
} from "@core/theme/themeStore";
import { isDemoModeRequested } from "@core/demo/demoMode";
import {
  DEMO_DANMU_INITIAL,
  DEMO_GUEST_USER,
  DEMO_HOST_USER,
  DEMO_INITIAL_SETUP,
  DEMO_INVITATIONS,
  DEMO_MEMBERS,
  DEMO_POLAROIDS,
  DEMO_ROOM,
} from "@core/demo/mockData";
import { apiFetch } from "@app/apiClient";
import { AppShell } from "@app/AppShell";
import { HostInvitationsPanel } from "@modules/invitations/HostInvitationsPanel";
import { InvitationPage } from "@modules/invitations/InvitationPage";
import { PartyGamesArenaPage } from "@modules/party-games/PartyGamesArenaPage";
import {
  arrangeGridPolaroids,
  bringPolaroidToFront,
  movePolaroid,
  scatterPolaroids,
  togglePolaroidReaction,
} from "@modules/photo-wall/domain/polaroidWallLogic";
import { PolaroidWallPage } from "@modules/photo-wall/PolaroidWallPage";
import { PartyLobbyPage } from "@modules/rooms/PartyLobbyPage";
import { SetupWizardPage } from "@modules/setup/SetupWizardPage";
import { TvStagePage } from "@modules/tv-stage/TvStagePage";
import { GlobalMusicDock } from "@modules/music-player/GlobalMusicDock";
import { useSharedPlayer } from "@modules/music-player/useSharedPlayer";
import {
  mergeDanmuAdded,
  mergePhotoAdded,
  mergePhotoMoved,
  mergePhotoReacted,
} from "@core/realtime/roomEventReducer";
import { useRoomRealtime } from "@core/realtime/useRoomRealtime";

function extractInviteCodeFromPath(pathname: string): string | null {
  const match = /^\/invite\/([A-Za-z0-9_-]+)/.exec(pathname);
  return match?.[1] ?? null;
}

export function App() {
  const queryParams = new URLSearchParams(window.location.search);
  const [demoMode, setDemoMode] = useState<boolean>(() => isDemoModeRequested());
  const [locale, setLocale] = useState<SupportedLocale>(() =>
    detectInitialLocale(queryParams.get("lang"))
  );
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadSavedThemePreference());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [setupStatus, setSetupStatus] = useState<PublicSetupStatus | null>(null);
  const [bootstrapLoaded, setBootstrapLoaded] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | null>(() =>
    extractInviteCodeFromPath(window.location.pathname)
  );
  const [activeModule, setActiveModule] = useState<ModuleId>("lobby");

  // Demo state stores
  const [demoInvitations, setDemoInvitations] = useState<HostInvitationItem[]>(DEMO_INVITATIONS);
  const [demoPhotos, setDemoPhotos] = useState<PolaroidPhotoItem[]>(DEMO_POLAROIDS);
  const [demoDanmu, setDemoDanmu] = useState<DanmuMessage[]>(DEMO_DANMU_INITIAL);
  const [demoMyRsvp, setDemoMyRsvp] = useState<RsvpRecord | null>(null);
  const [globalMusicPlaying, setGlobalMusicPlaying] = useState(false);

  // Live backend room state (used when demoMode === false)
  const [liveRoom, setLiveRoom] = useState<RoomInfo | null>(null);
  const [liveMembers, setLiveMembers] = useState<RoomMember[]>([]);
  const [livePhotos, setLivePhotos] = useState<PolaroidPhotoItem[]>([]);
  const [liveDanmu, setLiveDanmu] = useState<DanmuMessage[]>([]);
  const [liveGameRevision, setLiveGameRevision] = useState(0);
  const [liveWakeSignal, setLiveWakeSignal] = useState(0);
  const [openJamSignal, setOpenJamSignal] = useState(0);
  const player = useSharedPlayer({ demoMode, user, locale });

  const { wsState: liveWsState } = useRoomRealtime({
    enabled: !demoMode && Boolean(user) && Boolean(liveRoom?.code),
    roomCode: liveRoom?.code ?? null,
    onRoomSnapshot: (room, members) => {
      setLiveRoom(room);
      setLiveMembers(members);
    },
    onMembersUpdated: (members) => {
      setLiveMembers(members);
    },
    onPhotoAdded: (photo) => {
      setLivePhotos((prev) => mergePhotoAdded(prev, photo));
    },
    onPhotoMoved: (payload) => {
      setLivePhotos((prev) => mergePhotoMoved(prev, payload));
    },
    onPhotoReacted: (payload) => {
      setLivePhotos((prev) => mergePhotoReacted(prev, payload));
    },
    onDanmuAdded: (danmu) => {
      setLiveDanmu((prev) => mergeDanmuAdded(prev, danmu));
    },
    onGameStateUpdated: () => {
      setLiveGameRevision((n) => n + 1);
    },
    onPrivateWake: () => {
      setLiveWakeSignal((n) => n + 1);
    },
  });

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

  const enterDemoState = useCallback(
    (perspective: "setup" | "host" | "guest" | "invite") => {
      setDemoMode(true);
      setBootstrapLoaded(true);
      if (perspective === "setup") {
        setInviteCode(null);
        setUser(null);
        setSetupStatus({ ...DEMO_INITIAL_SETUP });
        setActiveModule("lobby");
      } else if (perspective === "host") {
        setInviteCode(null);
        setUser(DEMO_HOST_USER);
        setSetupStatus((prev) => ({
          ...(prev ?? DEMO_INITIAL_SETUP),
          setupCompleted: true,
          hasAnyUser: true,
        }));
      } else if (perspective === "guest") {
        setInviteCode(null);
        setUser(DEMO_GUEST_USER);
        setSetupStatus((prev) => ({
          ...(prev ?? DEMO_INITIAL_SETUP),
          setupCompleted: true,
          hasAnyUser: true,
        }));
        setActiveModule((curr) =>
          curr === "invitations" || curr === "settings" ? "lobby" : curr
        );
      } else {
        const targetCode = demoInvitations[0]?.invitation.code ?? "MUC2026A";
        setInviteCode(targetCode);
        setSetupStatus((prev) => ({
          ...(prev ?? DEMO_INITIAL_SETUP),
          setupCompleted: true,
          hasAnyUser: true,
        }));
      }
    },
    [demoInvitations]
  );

  const loadBootstrap = useCallback(async () => {
    if (demoMode) {
      setSetupStatus((prev) => prev ?? { ...DEMO_INITIAL_SETUP });
      setBootstrapLoaded(true);
      return;
    }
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
    setBootstrapLoaded(true);
  }, [demoMode]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (demoMode || !liveRoom) {
      return;
    }
    const code = encodeURIComponent(liveRoom.code);
    void apiFetch<{ photos: PolaroidPhotoItem[] }>(`/api/rooms/${code}/photos`).then((res) => {
      if (res.ok) {
        setLivePhotos(res.data.photos);
      }
    });
    void apiFetch<{ danmu: DanmuMessage[] }>(`/api/rooms/${code}/danmu`).then((res) => {
      if (res.ok) {
        setLiveDanmu(res.data.danmu);
      }
    });
  }, [demoMode, liveRoom]);

  const handleLocaleChange = async (next: SupportedLocale) => {
    setLocale(next);
    if (!demoMode && user) {
      await apiFetch("/api/auth/me/locale", {
        method: "PATCH",
        body: JSON.stringify({ locale: next }),
      });
    }
  };

  const handleStartSsoLogin = (targetInviteCode?: string) => {
    if (demoMode) {
      setUser(DEMO_GUEST_USER);
      return;
    }
    const params = new URLSearchParams({
      lang: locale,
      returnTo: targetInviteCode ? `/invite/${targetInviteCode}` : "/",
    });
    if (targetInviteCode) {
      params.set("invite", targetInviteCode);
    }
    window.location.assign(`/api/auth/login?${params.toString()}`);
  };

  const handleSignOut = async () => {
    if (demoMode) {
      setUser(null);
      return;
    }
    const res = await apiFetch<{ postLogoutUrl: string }>("/api/auth/logout", {
      method: "POST",
    });
    setUser(null);
    if (res.ok && res.data.postLogoutUrl) {
      window.location.assign(res.data.postLogoutUrl);
    }
  };

  const handleSelectModule = (id: ModuleId) => {
    if (inviteCode) {
      setInviteCode(null);
      window.history.pushState({}, "", "/");
    }
    setActiveModule(id);
  };

  const handleDemoCreateInvitation = (input: {
    location: string;
    locationLat: number | null;
    locationLng: number | null;
    locationDisplayName: string | null;
    eventTimeUtc: string;
    customNoteHtml: string;
  }) => {
    const code = `PTY${Math.floor(1000 + Math.random() * 9000)}`;
    const newItem: HostInvitationItem = {
      invitation: {
        id: `demo-inv-${Date.now()}`,
        code,
        eventTitle: {
          en: "OwO Birthday Celebration",
          "zh-CN": "OwO 生日狂欢派对",
          de: "OwO Geburtstagsfeier",
          id: "Perayaan Ulang Tahun OwO",
        },
        eventTimeUtc: input.eventTimeUtc,
        location: input.location,
        locationLat: input.locationLat,
        locationLng: input.locationLng,
        locationDisplayName: input.locationDisplayName,
        welcomeMessage: {
          en: "Register with OwO SSO in advance to join!",
          "zh-CN": "请提前用 OwO SSO 注册登录确认出席吧！",
          de: "Registriere dich vorab mit OwO SSO!",
          id: "Daftar lewat OwO SSO lebih awal!",
        },
        customNoteHtml: input.customNoteHtml,
        createdAt: new Date().toISOString(),
      },
      shareUrl: `${window.location.origin}/invite/${code}?demo=1`,
      rsvps: [],
      summary: { attending: 0, maybe: 0, declined: 0 },
    };
    setDemoInvitations((prev) => [newItem, ...prev]);
  };

  const handleDemoDeleteInvitation = (id: string) => {
    setDemoInvitations((prev) => prev.filter((item) => item.invitation.id !== id));
  };

  const handleDemoRsvpSubmit = (input: {
    status: RsvpStatus;
    preferredLocale: SupportedLocale;
    dietaryNote: string;
    wishMessage: string;
  }) => {
    const target = demoInvitations[0];
    if (!target) {
      return;
    }
    const rsvp: RsvpRecord = {
      id: `demo-rsvp-${Date.now()}`,
      invitationId: target.invitation.id,
      userId: user?.id ?? DEMO_GUEST_USER.id,
      displayName: user?.displayName ?? DEMO_GUEST_USER.displayName,
      username: user?.username ?? DEMO_GUEST_USER.username,
      status: input.status,
      preferredLocale: input.preferredLocale,
      dietaryNote: input.dietaryNote,
      wishMessage: input.wishMessage,
      updatedAt: new Date().toISOString(),
    };
    setDemoMyRsvp(rsvp);
  };

  const handleTogglePhotoReaction = (
    photoId: string,
    reaction: PolaroidReactionType,
    userId: string
  ) => {
    setDemoPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? togglePolaroidReaction(p, reaction, userId) : p))
    );
  };

  const isInitialSetupActive =
    bootstrapLoaded &&
    !inviteCode &&
    Boolean(
      setupStatus &&
        !setupStatus.setupCompleted &&
        (!setupStatus.hasAnyUser || user?.role === "host")
    );

  const demoInvitationMatch =
    demoMode && inviteCode
      ? demoInvitations.find((d) => d.invitation.code === inviteCode) ?? demoInvitations[0]
      : undefined;

  const demoPublicInvitation: PublicInvitation | undefined = demoInvitationMatch
    ? {
        code: demoInvitationMatch.invitation.code,
        eventTitle: demoInvitationMatch.invitation.eventTitle,
        eventTimeUtc: demoInvitationMatch.invitation.eventTimeUtc,
        location: demoInvitationMatch.invitation.location,
        locationLat: demoInvitationMatch.invitation.locationLat,
        locationLng: demoInvitationMatch.invitation.locationLng,
        locationDisplayName: demoInvitationMatch.invitation.locationDisplayName,
        welcomeMessage: demoInvitationMatch.invitation.welcomeMessage,
        customNoteHtml: demoInvitationMatch.invitation.customNoteHtml,
        isExpired: false,
        isActive: true,
        rsvpSummary: demoInvitationMatch.summary,
      }
    : undefined;

  const demoBar = demoMode ? (
    <section className="demo-bar" aria-label={defaultLocalizer.t(locale, "demo.badge")}>
      <div className="party-row" style={{ justifyContent: "space-between" }}>
        <div className="party-row">
          <span className="party-badge">{defaultLocalizer.t(locale, "demo.badge")}</span>
          <span className="party-muted">{defaultLocalizer.t(locale, "demo.description")}</span>
        </div>
        <button
          type="button"
          className="party-btn"
          onClick={() => {
            setDemoMode(false);
            setUser(null);
            setInviteCode(null);
            void loadBootstrap();
          }}
        >
          {defaultLocalizer.t(locale, "demo.exitBtn")}
        </button>
      </div>

      <div className="party-row">
        <button type="button" className="party-chip" onClick={() => enterDemoState("setup")}>
          {defaultLocalizer.t(locale, "demo.viewSetup")}
        </button>
        <button type="button" className="party-chip" onClick={() => enterDemoState("host")}>
          {defaultLocalizer.t(locale, "demo.viewHost")}
        </button>
        <button type="button" className="party-chip" onClick={() => enterDemoState("guest")}>
          {defaultLocalizer.t(locale, "demo.viewGuest")}
        </button>
        <button type="button" className="party-chip" onClick={() => enterDemoState("invite")}>
          {defaultLocalizer.t(locale, "demo.viewInvite")}
        </button>
        <button
          type="button"
          className="party-chip"
          onClick={() => {
            setDemoInvitations(DEMO_INVITATIONS);
            setDemoPhotos(DEMO_POLAROIDS);
            setDemoDanmu(DEMO_DANMU_INITIAL);
            setDemoMyRsvp(null);
            enterDemoState("setup");
          }}
        >
          {defaultLocalizer.t(locale, "demo.resetBtn")}
        </button>
      </div>
    </section>
  ) : null;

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
          demoInvitation={demoPublicInvitation}
          demoMyRsvp={demoMode ? demoMyRsvp : undefined}
          onDemoSubmitRsvp={demoMode ? handleDemoRsvpSubmit : undefined}
        />
      );
    }

    if (isInitialSetupActive && setupStatus) {
      return (
        <SetupWizardPage
          locale={locale}
          mode="initial"
          currentStatus={setupStatus}
          demoMode={demoMode}
          onUpdated={(next) => {
            setSetupStatus(next);
            if (demoMode && !user) {
              setUser(DEMO_HOST_USER);
            }
          }}
        />
      );
    }

    if (activeModule === "settings" && user?.role === "host" && setupStatus) {
      return (
        <SetupWizardPage
          locale={locale}
          mode="settings"
          currentStatus={setupStatus}
          demoMode={demoMode}
          onUpdated={setSetupStatus}
        />
      );
    }

    if (activeModule === "invitations" && user?.role === "host") {
      return (
        <HostInvitationsPanel
          locale={locale}
          demoMode={demoMode}
          demoItems={demoInvitations}
          onDemoCreate={handleDemoCreateInvitation}
          onDemoDelete={handleDemoDeleteInvitation}
        />
      );
    }

    if (activeModule === "photo-wall" && user) {
      return (
        <PolaroidWallPage
          locale={locale}
          user={user}
          photos={demoMode ? demoPhotos : livePhotos}
          liveRoomCode={demoMode ? null : liveRoom?.code}
          onAddPhoto={(photo) => {
            if (demoMode || !liveRoom) {
              setDemoPhotos((prev) => [photo, ...prev]);
              return;
            }
            void apiFetch<{ photo: PolaroidPhotoItem }>(
              `/api/rooms/${encodeURIComponent(liveRoom.code)}/photos`,
              {
                method: "POST",
                body: JSON.stringify({
                  imageBase64: photo.imageUrl,
                  captionText: defaultLocalizer.pick(photo.caption, locale),
                  wishOriginal: photo.wishOriginal,
                  naturalWidth: photo.naturalWidth,
                  naturalHeight: photo.naturalHeight,
                }),
              }
            ).then((res) => {
              if (res.ok) {
                setLivePhotos((prev) => [res.data.photo, ...prev]);
              }
            });
          }}
          onToggleReaction={(photoId, reaction, userId) => {
            if (demoMode || !liveRoom) {
              handleTogglePhotoReaction(photoId, reaction, userId);
              return;
            }
            void apiFetch<{
              photoId: string;
              reactionUsers: Record<PolaroidReactionType, string[]>;
            }>(
              `/api/rooms/${encodeURIComponent(liveRoom.code)}/photos/${encodeURIComponent(photoId)}/reactions`,
              {
                method: "POST",
                body: JSON.stringify({ reaction }),
              }
            ).then((res) => {
              if (res.ok) {
                setLivePhotos((prev) =>
                  prev.map((p) =>
                    p.id === res.data.photoId
                      ? { ...p, reactionUsers: res.data.reactionUsers }
                      : p
                  )
                );
              }
            });
          }}
          onMovePhoto={(photoId, x, y) => {
            if (demoMode || !liveRoom) {
              setDemoPhotos((prev) => movePolaroid(prev, photoId, x, y));
              return;
            }
            setLivePhotos((prev) => movePolaroid(prev, photoId, x, y));
            void apiFetch(
              `/api/rooms/${encodeURIComponent(liveRoom.code)}/photos/${encodeURIComponent(photoId)}/position`,
              {
                method: "PATCH",
                body: JSON.stringify({ x, y, bringToFront: true }),
              }
            );
          }}
          onBringToFront={(photoId) => {
            if (demoMode) {
              setDemoPhotos((prev) => bringPolaroidToFront(prev, photoId));
            } else {
              setLivePhotos((prev) => bringPolaroidToFront(prev, photoId));
            }
          }}
          onScatterPhotos={() => {
            if (demoMode) {
              setDemoPhotos((prev) => scatterPolaroids(prev));
            } else {
              setLivePhotos((prev) => scatterPolaroids(prev));
            }
          }}
          onArrangeGrid={() => {
            if (demoMode) {
              setDemoPhotos((prev) => arrangeGridPolaroids(prev));
            } else {
              setLivePhotos((prev) => arrangeGridPolaroids(prev));
            }
          }}
        />
      );
    }

    if (activeModule === "party-games" && user) {
      return (
        <PartyGamesArenaPage
          locale={locale}
          user={user}
          members={demoMode ? DEMO_MEMBERS : liveMembers}
          demoMode={demoMode}
          externalMusicPlaying={globalMusicPlaying}
          liveRoomCode={demoMode ? null : liveRoom?.code}
          liveGameRevision={liveGameRevision}
          liveWakeSignal={liveWakeSignal}
        />
      );
    }

    if (activeModule === "tv-stage" && user) {
      return (
        <TvStagePage
          locale={locale}
          photos={demoMode ? demoPhotos : livePhotos}
          danmuList={demoMode ? demoDanmu : liveDanmu}
          player={player}
          onOpenJam={() => setOpenJamSignal((s) => s + 1)}
          onSendDanmu={(text) => {
            if (demoMode || !liveRoom) {
              setDemoDanmu((prev) => [
                { id: `dm-${Date.now()}`, author: user.displayName, locale, text },
                ...prev,
              ]);
              return;
            }
            void apiFetch<{ danmu: DanmuMessage }>(
              `/api/rooms/${encodeURIComponent(liveRoom.code)}/danmu`,
              {
                method: "POST",
                body: JSON.stringify({ text, locale }),
              }
            ).then((res) => {
              if (res.ok) {
                setLiveDanmu((prev) => [res.data.danmu, ...prev]);
              }
            });
          }}
        />
      );
    }

    return (
      <PartyLobbyPage
        locale={locale}
        user={user}
        roomCreationPolicy={setupStatus?.roomCreationPolicy ?? "admin_only"}
        onStartSsoLogin={() => handleStartSsoLogin()}
        demoMode={demoMode}
        demoRoom={DEMO_ROOM}
        demoMembers={DEMO_MEMBERS}
        liveRoom={liveRoom}
        liveMembers={liveMembers}
        liveWsState={liveWsState}
        onEnterDemoMode={() => enterDemoState("setup")}
        onRoomJoined={(room, members) => {
          setLiveRoom(room);
          setLiveMembers(members);
        }}
      />
    );
  };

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
      demoBar={demoBar}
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
