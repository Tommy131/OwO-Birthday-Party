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

interface PartyLobbyPageProps {
  locale: SupportedLocale;
  user: UserProfile | null;
  roomCreationPolicy: RoomCreationPolicy;
  onStartSsoLogin: () => void;
  live: LiveRoom;
}

type PendingConfirm = { kind: "close" } | { kind: "remove"; member: RoomMember };

export function PartyLobbyPage({
  locale,
  user,
  roomCreationPolicy,
  onStartSsoLogin,
  live,
}: PartyLobbyPageProps) {
  const [roomName, setRoomName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [aiStatus, setAiStatus] = useState<AiServiceStatus | null>(null);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [actionError, setActionError] = useState<ApiErrorBody | null>(null);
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

  return (
    <div className="party-container">
      <section className="party-card">
        <h1 className="party-h1">{t("lobby.title")}</h1>
        <p className="party-muted">{t("app.welcome", { host: user.displayName })}</p>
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
        {live.status === "loading" ? <p role="status">{t("common.loading")}</p> : null}
      </section>

      {room ? (
        <>
          <section className="party-card party-card--highlight">
            <div className="party-row party-row--between">
              <div>
                <h2 className="party-h2">{room.name}</h2>
                <p className="party-muted party-mono">{room.code}</p>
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
            <ul className="party-list">
              {live.members.map((m) => {
                const online = live.onlineIds.includes(m.userId);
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
                      <span
                        className={`party-badge ${
                          online ? "party-badge--ok" : "party-badge--warn"
                        }`}
                      >
                        {t(online ? "lobby.online" : "lobby.offline")}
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

          <section className="party-card">
            <QrCodeCard
              locale={locale}
              url={`${window.location.origin}/join/${room.code}`}
              title={t("lobby.joinQrTitle")}
              subtitle={t("lobby.joinQrSubtitle", { code: room.code })}
              openLabel={t("lobby.openJoinLink")}
            />
          </section>
        </>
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
                      className="party-btn party-btn--accent"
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
              <form className="party-card" onSubmit={handleCreate}>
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

            <form className="party-card" onSubmit={handleJoin}>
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
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
              </div>
              <button type="submit" className="party-btn party-btn--accent">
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
              <span>{t("lobby.chatGptCli")}</span>
              <span className="party-badge">
                {t(aiStatus.chatGptCli.enabled ? "lobby.aiReady" : "lobby.aiFallback")}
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
