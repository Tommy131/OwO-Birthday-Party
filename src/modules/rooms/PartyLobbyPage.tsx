import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type {
  AiServiceStatus,
  RoomCreationPolicy,
  RoomInfo,
  RoomMember,
  SupportedLocale,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch } from "@app/apiClient";

interface PartyLobbyPageProps {
  locale: SupportedLocale;
  user: UserProfile | null;
  roomCreationPolicy: RoomCreationPolicy;
  onStartSsoLogin: () => void;
  demoMode?: boolean | undefined;
  demoRoom?: RoomInfo | undefined;
  demoMembers?: RoomMember[] | undefined;
  onEnterDemoMode?: (() => void) | undefined;
  onRoomJoined?: ((room: RoomInfo, members: RoomMember[]) => void) | undefined;
}

type WsState = "disconnected" | "connecting" | "connected";

export function PartyLobbyPage({
  locale,
  user,
  roomCreationPolicy,
  onStartSsoLogin,
  demoMode = false,
  demoRoom,
  demoMembers,
  onEnterDemoMode,
  onRoomJoined,
}: PartyLobbyPageProps) {
  const [roomName, setRoomName] = useState("");
  const [joinCode, setJoinCode] = useState(demoRoom?.code ?? "");
  const [activeRoom, setActiveRoom] = useState<RoomInfo | null>(demoMode ? (demoRoom ?? null) : null);
  const [members, setMembers] = useState<RoomMember[]>(demoMode ? (demoMembers ?? []) : []);
  const [aiStatus, setAiStatus] = useState<AiServiceStatus | null>(
    demoMode
      ? {
          cosyVoice: { enabled: true, reachable: true, baseUrl: "http://127.0.0.1:50000" },
          chatGptCli: { enabled: true, command: "chatgpt" },
        }
      : null
  );
  const [wsState, setWsState] = useState<WsState>(demoMode ? "connected" : "disconnected");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!user || demoMode) {
      return;
    }
    void apiFetch<AiServiceStatus>("/api/ai-host/status").then((res) => {
      if (res.ok) {
        setAiStatus(res.data);
      }
    });
  }, [user, demoMode]);

  const connectRoomWs = useCallback((roomCode: string) => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsState("connecting");
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(
      `${proto}//${window.location.host}/ws?room=${encodeURIComponent(roomCode)}`
    );
    wsRef.current = ws;

    ws.onopen = () => setWsState("connected");
    ws.onclose = () => setWsState("disconnected");
    ws.onerror = () => setWsState("disconnected");
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          channel: "public" | "private";
          type: string;
          payload: { room?: RoomInfo; members?: RoomMember[] };
        };
        if (msg.channel === "public") {
          if (msg.type === "room.snapshot" && msg.payload.room && msg.payload.members) {
            setActiveRoom(msg.payload.room);
            setMembers(msg.payload.members);
            onRoomJoined?.(msg.payload.room, msg.payload.members);
          } else if (msg.type === "room.members.updated" && msg.payload.members) {
            setMembers(msg.payload.members);
          }
        }
      } catch {
        // ignore invalid frames
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const name = roomName.trim() || defaultLocalizer.t(locale, "lobby.roomNamePlaceholder");
    if (demoMode) {
      const code = "PARTY9";
      setActiveRoom({
        id: `demo-room-${Date.now()}`,
        code,
        name,
        hostUserId: user?.id ?? "demo-host-1",
        status: "open",
        createdAt: new Date().toISOString(),
      });
      setJoinCode(code);
      setWsState("connected");
      return;
    }
    const res = await apiFetch<{ room: RoomInfo }>("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setActiveRoom(res.data.room);
    setJoinCode(res.data.room.code);
    onRoomJoined?.(res.data.room, []);
    connectRoomWs(res.data.room.code);
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      return;
    }
    if (demoMode) {
      setActiveRoom({
        id: "demo-room-join",
        code,
        name: demoRoom?.name ?? `Room ${code}`,
        hostUserId: "demo-host-1",
        status: "open",
        createdAt: new Date().toISOString(),
      });
      setMembers(demoMembers ?? []);
      setWsState("connected");
      return;
    }
    const res = await apiFetch<{ room: RoomInfo; members: RoomMember[] }>(
      `/api/rooms/${encodeURIComponent(code)}/join`,
      { method: "POST" }
    );
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setActiveRoom(res.data.room);
    setMembers(res.data.members);
    onRoomJoined?.(res.data.room, res.data.members);
    connectRoomWs(res.data.room.code);
  };

  if (!user) {
    return (
      <div className="party-container">
        <section className="party-card party-card--highlight">
          <h1 className="party-h1">{defaultLocalizer.t(locale, "app.title")}</h1>
          <p className="party-muted">{defaultLocalizer.t(locale, "app.subtitle")}</p>
          <p className="party-banner">{defaultLocalizer.t(locale, "auth.requiredBanner")}</p>
          <div className="party-row">
            <button
              type="button"
              className="party-btn party-btn--primary"
              onClick={onStartSsoLogin}
            >
              {defaultLocalizer.t(locale, "auth.signInSso")}
            </button>
            {onEnterDemoMode ? (
              <button
                type="button"
                className="party-btn party-btn--accent"
                onClick={onEnterDemoMode}
              >
                {defaultLocalizer.t(locale, "demo.enterBtn")}
              </button>
            ) : null}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="party-container">
      <section className="party-card">
        <h1 className="party-h1">{defaultLocalizer.t(locale, "lobby.title")}</h1>
        <p className="party-muted">
          {defaultLocalizer.t(locale, "app.welcome", { host: user.displayName })}
        </p>

        {errorMsg ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorMsg}
          </p>
        ) : null}

        <div className="party-grid">
          {user.role === "host" || roomCreationPolicy === "all_members" ? (
            <form className="party-card" onSubmit={(e) => void handleCreateRoom(e)}>
              <h2 className="party-h2">{defaultLocalizer.t(locale, "lobby.createRoom")}</h2>
              <div className="party-field">
                <label htmlFor="create-room-name" className="party-label">
                  {defaultLocalizer.t(locale, "lobby.roomNamePlaceholder")}
                </label>
                <input
                  id="create-room-name"
                  type="text"
                  className="party-input"
                  value={roomName}
                  placeholder={defaultLocalizer.t(locale, "lobby.roomNamePlaceholder")}
                  onChange={(e) => setRoomName(e.target.value)}
                />
              </div>
              <button type="submit" className="party-btn party-btn--primary">
                {defaultLocalizer.t(locale, "lobby.createRoom")}
              </button>
            </form>
          ) : null}

          <form className="party-card" onSubmit={(e) => void handleJoinRoom(e)}>
            <h2 className="party-h2">{defaultLocalizer.t(locale, "lobby.joinTitle")}</h2>
            <div className="party-field">
              <label htmlFor="join-room-code" className="party-label">
                {defaultLocalizer.t(locale, "lobby.roomCodeLabel")}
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
              {defaultLocalizer.t(locale, "lobby.joinBtn")}
            </button>
          </form>
        </div>
      </section>

      {activeRoom ? (
        <section className="party-card party-card--highlight">
          <div className="party-row" style={{ justifyContent: "space-between" }}>
            <div>
              <h2 className="party-h2">{activeRoom.name}</h2>
              <p className="party-muted party-mono">{activeRoom.code}</p>
            </div>
            <span
              className={`party-badge ${
                wsState === "connected" ? "party-badge--ok" : "party-badge--warn"
              }`}
              role="status"
            >
              {wsState === "connected"
                ? defaultLocalizer.t(locale, "lobby.wsConnected")
                : wsState === "connecting"
                  ? defaultLocalizer.t(locale, "lobby.wsConnecting")
                  : defaultLocalizer.t(locale, "lobby.wsDisconnected")}
            </span>
          </div>

          <h3 className="party-label">
            {defaultLocalizer.t(locale, "lobby.membersTitle", { count: members.length })}
          </h3>
          <ul className="party-list">
            {members.map((m) => (
              <li key={m.userId} className="party-list__item">
                <span>
                  <strong>{m.displayName}</strong>{" "}
                  <span className="party-badge">{m.preferredLocale}</span>
                </span>
                <span className="party-badge">
                  {m.role === "host"
                    ? defaultLocalizer.t(locale, "auth.roleHost")
                    : defaultLocalizer.t(locale, "auth.roleGuest")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {aiStatus ? (
        <section className="party-card">
          <h2 className="party-h2">{defaultLocalizer.t(locale, "lobby.aiStatusTitle")}</h2>
          <div className="party-grid">
            <div className="party-list__item">
              <span>{defaultLocalizer.t(locale, "lobby.cosyVoice")}</span>
              <span className="party-badge">
                {aiStatus.cosyVoice.enabled && aiStatus.cosyVoice.reachable
                  ? defaultLocalizer.t(locale, "lobby.aiReady")
                  : defaultLocalizer.t(locale, "lobby.aiFallback")}
              </span>
            </div>
            <div className="party-list__item">
              <span>{defaultLocalizer.t(locale, "lobby.chatGptCli")}</span>
              <span className="party-badge">
                {aiStatus.chatGptCli.enabled
                  ? defaultLocalizer.t(locale, "lobby.aiReady")
                  : defaultLocalizer.t(locale, "lobby.aiFallback")}
              </span>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
