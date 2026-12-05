import { useEffect, useState, type FormEvent } from "react";
import type {
  AiServiceStatus,
  RoomCreationPolicy,
  RoomMember,
  SupportedLocale,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { apiFetch, type ApiErrorBody } from "@app/apiClient";
import type { LiveRoom } from "@app/useLiveRoom";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { PartyIcon } from "@core/ui/icons";
import { PageHeader } from "@core/ui/PageHeader";

interface PartyLobbyPageProps {
  locale: SupportedLocale;
  user: UserProfile | null;
  roomCreationPolicy: RoomCreationPolicy;
  onStartSsoLogin: () => void;
  live: LiveRoom;
  wall: PhotoWall;
  canUseDanmu: boolean;
  /** Shown once the cake has been cut: plays the cake-cutting show again. */
  onReplayCake?: (() => void) | undefined;
}

const DANMU_MAX = 200;

type PendingConfirm = { kind: "close" } | { kind: "remove"; member: RoomMember };

export function PartyLobbyPage({
  locale,
  user,
  roomCreationPolicy,
  onStartSsoLogin,
  live,
  wall,
  canUseDanmu,
  onReplayCake,
}: PartyLobbyPageProps) {
  const [roomName, setRoomName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [aiStatus, setAiStatus] = useState<AiServiceStatus | null>(null);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [actionError, setActionError] = useState<ApiErrorBody | null>(null);
  const [danmuText, setDanmuText] = useState("");
  const [sendingDanmu, setSendingDanmu] = useState(false);
  const [danmuError, setDanmuError] = useState<ApiErrorBody | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const isHost = user?.role === "host";

  useEffect(() => {
    if (!isHost) {
      return;
    }
    void apiFetch<AiServiceStatus>("/api/ai-host/status").then((res) => {
      if (res.ok) {
        setAiStatus(res.data);
      }
    });
  }, [isHost]);

  if (!user) {
    return (
      <div className="party-container">
        <section className="party-card party-card--highlight">
          <h1 className="party-h1">{t("app.title")}</h1>
          <p className="party-muted">{t("app.subtitle")}</p>
          <p className="party-banner">{t("auth.requiredBanner")}</p>
          <div className="party-row">
            <button type="button" className="party-btn party-btn--primary" onClick={onStartSsoLogin}>
              {t("auth.signInSso")}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const canCreate = isHost || roomCreationPolicy === "all_members";
  // The party belongs to its host, not to whoever happens to be looking at the lobby.
  const hostName =
    live.members.find((m) => m.role === "host")?.displayName ?? (isHost ? user.displayName : null);
  const error = actionError ?? live.error;
  const { room } = live;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);
    void live.create(roomName.trim() || t("lobby.roomNamePlaceholder"));
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (joinCode.trim()) {
      void live.join(joinCode);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 1800);
    } catch {
      // Clipboard can be blocked; the code stays visible to read out.
    }
  };

  const handleSubmitDanmu = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = danmuText.trim();
    if (!trimmed || sendingDanmu) return;
    setSendingDanmu(true);
    setDanmuError(null);
    void wall.sendDanmu(trimmed, locale).then((failure) => {
      setSendingDanmu(false);
      setDanmuError(failure);
      if (!failure) setDanmuText("");
    });
  };

  const handleRemoveDanmu = (danmuId: string) => {
    setDanmuError(null);
    void wall.removeDanmu(danmuId).then(setDanmuError);
  };

  return (
    <div className="party-container">
      <PageHeader
        title={t("lobby.title")}
        subtitle={hostName ? t("app.welcome", { host: hostName }) : t("app.subtitle")}
        actions={
          onReplayCake ? (
            <button type="button" className="party-chip" onClick={onReplayCake}>
              <PartyIcon name="cake" /> {t("cake.watchAgain")}
            </button>
          ) : undefined
        }
      >
        {live.notice ? (
          <p className="party-banner" role="status">
            {t(live.notice === "closed" ? "lobby.noticeClosed" : "lobby.noticeRemoved")}
          </p>
        ) : null}
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorText(locale, error)}
          </p>
        ) : null}
        {live.status === "loading" ? (
          <div className="party-skeleton" role="status" aria-busy="true" aria-label={t("lobby.loadingRoom")}>
            <span className="party-skeleton__line party-skeleton__line--wide" />
            <span className="party-skeleton__line" />
            <span className="party-skeleton__line party-skeleton__line--short" />
          </div>
        ) : null}
      </PageHeader>

      {room ? (
        <div className="lobby-columns">
          <section className="party-card party-card--highlight">
            <div className="party-row party-row--between">
              <div>
                <h2 className="party-h2">{room.name}</h2>
                <div className="party-row">
                  <p className="party-muted party-mono">{room.code}</p>
                  <button type="button" className="party-chip" onClick={() => void handleCopyCode(room.code)}>
                    <PartyIcon name="copy" size={16} />{" "}
                    {codeCopied ? t("hostInvite.copied") : t("lobby.copyCode")}
                  </button>
                </div>
              </div>
              <span
                className={`party-badge ${
                  live.wsState === "connected" ? "party-badge--ok" : "party-badge--warn"
                }`}
                role="status"
              >
                {t(
                  live.wsState === "connected"
                    ? "lobby.wsConnected"
                    : live.wsState === "connecting"
                      ? "lobby.wsConnecting"
                      : "lobby.wsDisconnected"
                )}
              </span>
            </div>

            <h3 className="party-label">
              {t("lobby.membersTitle", { count: live.members.length })} ·{" "}
              {t("lobby.onlineCount", { count: live.onlineIds.length })}
            </h3>
            <ul className="party-list lobby-members">
              {live.members.map((m) => {
                const online = live.onlineIds.includes(m.userId);
                const activeGame = online ? (live.memberGames[m.userId] ?? null) : null;
                const statusBadgeClass = !online
                  ? "party-badge--warn"
                  : activeGame
                    ? "party-badge--playing"
                    : "party-badge--ok";
                const statusLabel = !online
                  ? t("lobby.offline")
                  : activeGame
                    ? t("lobby.inGame", { game: t(GAME_TITLE_KEYS[activeGame]) })
                    : t("lobby.online");
                return (
                  <li key={m.userId} className="party-list__item">
                    <span>
                      <strong>{m.displayName}</strong>{" "}
                      <span className="party-badge">{m.preferredLocale}</span>{" "}
                      {m.role === "host" ? (
                        <span className="party-badge">{t("auth.roleHost")}</span>
                      ) : null}
                    </span>
                    <span className="party-row">
                      <span className={`party-badge ${statusBadgeClass}`}>
                        {statusLabel}
                      </span>
                      {isHost && m.userId !== user.id ? (
                        <button
                          type="button"
                          className="party-chip"
                          onClick={() => setPending({ kind: "remove", member: m })}
                        >
                          {t("lobby.removeMember")}
                        </button>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="party-row">
              <button type="button" className="party-btn" onClick={live.leave}>
                {t("lobby.switchRoom")}
              </button>
              {isHost ? (
                <button
                  type="button"
                  className="party-btn party-btn--danger"
                  onClick={() => setPending({ kind: "close" })}
                >
                  {t("lobby.closeRoom")}
                </button>
              ) : null}
            </div>
          </section>

          <div className="lobby-side">
            <section className="party-card">
              <QrCodeCard
                locale={locale}
                url={`${window.location.origin}/join/${room.code}`}
                title={t("lobby.joinQrTitle")}
                subtitle={t("lobby.joinQrSubtitle", { code: room.code })}
                openLabel={t("lobby.openJoinLink")}
              />
            </section>

            <section className="party-card" aria-labelledby="lobby-danmu-heading">
              <h2 id="lobby-danmu-heading" className="party-h2">
                {t("tv.danmuTitle")}
              </h2>
              {!canUseDanmu ? (
                <p className="party-banner" role="status">
                  {t("access.partyClosed")}
                </p>
              ) : (
                <>
                  {danmuError ? (
                    <p className="party-banner party-banner--error" role="alert">
                      {errorText(locale, danmuError)}
                    </p>
                  ) : null}
                  <form className="party-row lobby-danmu-form" onSubmit={handleSubmitDanmu}>
                    <input
                      type="text"
                      className="party-input lobby-danmu-input"
                      maxLength={DANMU_MAX}
                      aria-label={t("tv.danmuPlaceholder")}
                      placeholder={t("tv.danmuPlaceholder")}
                      value={danmuText}
                      disabled={sendingDanmu}
                      onChange={(e) => setDanmuText(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="party-btn party-btn--primary"
                      disabled={sendingDanmu}
                    >
                      {sendingDanmu ? t("common.sending") : t("tv.sendDanmu")}
                    </button>
                  </form>
                  <p className="party-muted party-caption" aria-live="off">
                    {t("common.charCount", { used: danmuText.length, max: DANMU_MAX })}
                  </p>
                  {wall.danmu.length === 0 ? (
                    <p className="party-muted">{t("tv.danmuEmpty")}</p>
                  ) : (
                    <ul className="party-list">
                      {wall.danmu.slice(0, 8).map((item) => (
                        <li key={item.id} className="party-list__item">
                          <span className="lobby-danmu-text">
                            <strong>{item.author}</strong>: {item.text}
                          </span>
                          <span className="party-row">
                            <span className="party-badge">{item.locale}</span>
                            {isHost ? (
                              <button
                                type="button"
                                className="party-chip"
                                aria-label={t("tv.deleteDanmu", { author: item.author })}
                                onClick={() => handleRemoveDanmu(item.id)}
                              >
                                <PartyIcon name="close" size={16} />
                              </button>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {live.status === "choosing" ? (
        <section className="party-card">
          {live.openRooms.length > 0 ? (
            <>
              <h2 className="party-h2">{t("lobby.openRooms")}</h2>
              <ul className="party-list">
                {live.openRooms.map((open) => (
                  <li key={open.id} className="party-list__item">
                    <span>
                      <strong>{open.name}</strong>{" "}
                      <span className="party-badge party-mono">{open.code}</span>
                    </span>
                    <button
                      type="button"
                      className="party-btn party-btn--primary"
                      onClick={() => void live.join(open.code)}
                    >
                      {t("lobby.joinBtn")}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="party-banner" role="status">
              {t(canCreate ? "lobby.noRoomsHost" : "lobby.noRoomsGuest")}
            </p>
          )}

          <div className="party-grid">
            {canCreate ? (
              <form className="party-subcard" onSubmit={handleCreate}>
                <h2 className="party-h2">{t("lobby.createRoom")}</h2>
                <div className="party-field">
                  <label htmlFor="create-room-name" className="party-label">
                    {t("lobby.roomNameLabel")}
                  </label>
                  <input
                    id="create-room-name"
                    type="text"
                    className="party-input"
                    maxLength={100}
                    value={roomName}
                    placeholder={t("lobby.roomNamePlaceholder")}
                    onChange={(e) => setRoomName(e.target.value)}
                  />
                </div>
                <button type="submit" className="party-btn party-btn--primary">
                  {t("lobby.createRoom")}
                </button>
              </form>
            ) : null}

            <form className="party-subcard" onSubmit={handleJoin}>
              <h2 className="party-h2">{t("lobby.joinTitle")}</h2>
              <div className="party-field">
                <label htmlFor="join-room-code" className="party-label">
                  {t("lobby.roomCodeLabel")}
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  className="party-input party-mono"
                  maxLength={8}
                  required
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby="join-room-hint"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
              </div>
              <p id="join-room-hint" className="party-muted party-caption">
                {t("lobby.joinCodeHint")}
              </p>
              <button type="submit" className="party-btn">
                {t("lobby.joinBtn")}
              </button>
            </form>
          </div>
        </section>
      ) : null}

      {aiStatus ? (
        <section className="party-card">
          <h2 className="party-h2">{t("lobby.aiStatusTitle")}</h2>
          <div className="party-grid">
            <div className="party-list__item">
              <span>{t("lobby.cosyVoice")}</span>
              <span className="party-badge">
                {t(
                  aiStatus.cosyVoice.enabled && aiStatus.cosyVoice.reachable
                    ? "lobby.aiReady"
                    : "lobby.aiFallback"
                )}
              </span>
            </div>
            <div className="party-list__item">
              <span>{t("lobby.localLlm")}</span>
              <span className="party-badge">
                {t(
                  aiStatus.localLlm.enabled && aiStatus.localLlm.reachable
                    ? "lobby.aiReady"
                    : "lobby.aiFallback"
                )}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      <ConfirmModal
        open={pending !== null}
        title={
          pending?.kind === "remove"
            ? t("lobby.confirmRemoveTitle", { name: pending.member.displayName })
            : t("lobby.confirmCloseTitle")
        }
        description={t(
          pending?.kind === "remove" ? "lobby.confirmRemoveDesc" : "lobby.confirmCloseDesc"
        )}
        confirmLabel={t(pending?.kind === "remove" ? "lobby.removeMember" : "lobby.closeRoom")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        onConfirm={() => {
          if (pending?.kind === "remove") {
            void live.removeMember(pending.member.userId).then(setActionError);
          } else {
            void live.closeRoom().then(setActionError);
          }
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
