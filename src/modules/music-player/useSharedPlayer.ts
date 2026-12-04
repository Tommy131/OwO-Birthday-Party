import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupportedLocale, UserProfile } from "@domain/types";
import type { ScreenSnapshot } from "@domain/screen";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch, type ApiResponse } from "@app/apiClient";
import { extractTitleFromFilename } from "@modules/music-player/domain/playlistLogic";
import {
  positionAt,
  type PlayerCommand,
  type SharedPlayerState,
  type SharedTrack,
} from "@modules/music-player/domain/sharedPlayer";

export interface PlayerActionResult {
  ok: boolean;
  error?: string | undefined;
}

export interface SpeakerReport {
  revision: number;
  positionSec: number | null;
  durationSec: number | null;
  endedTrackId?: string | undefined;
}

export interface SharedPlayer {
  /** `null` while loading and for visitors who are not signed in. */
  state: SharedPlayerState | null;
  tracks: SharedTrack[];
  /** The television; it shares this instance-wide channel. */
  screen: ScreenSnapshot | null;
  userId: string | null;
  isHost: boolean;
  canControl: boolean;
  isSpeaker: boolean;
  /** Current playback position, corrected for the difference to the server clock. */
  currentPosition(): number;
  send(command: PlayerCommand): Promise<PlayerActionResult>;
  claimSpeaker(): Promise<PlayerActionResult>;
  releaseSpeaker(): Promise<PlayerActionResult>;
  setGuestControl(enabled: boolean): Promise<PlayerActionResult>;
  report(report: SpeakerReport): void;
  uploadTrack(file: File): Promise<PlayerActionResult>;
  addUrlTrack(url: string, title: string): Promise<PlayerActionResult>;
  removeTrack(id: string): Promise<PlayerActionResult>;
  bindJam(url: string, label: string): Promise<PlayerActionResult>;
  clearJam(): Promise<PlayerActionResult>;
}

interface Snapshot {
  state: SharedPlayerState;
  tracks: SharedTrack[];
  serverNowMs: number;
}

const DEVICE_KEY = "owo.player.deviceId";
const BACKOFF_MS = [1000, 2000, 4000, 8000];
const DONE: PlayerActionResult = { ok: true };

function loadDeviceId(): string {
  const fresh = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const saved = window.localStorage.getItem(DEVICE_KEY);
    if (saved) {
      return saved;
    }
    window.localStorage.setItem(DEVICE_KEY, fresh);
  } catch {
    // Private mode: the id lasts for this page only.
  }
  return fresh;
}

export function useSharedPlayer({
  user,
  locale,
}: {
  user: UserProfile | null;
  locale: SupportedLocale;
}): SharedPlayer {
  const [deviceId] = useState(loadDeviceId);
  const [state, setState] = useState<SharedPlayerState | null>(null);
  const [tracks, setTracks] = useState<SharedTrack[]>([]);
  const [screen, setScreen] = useState<ScreenSnapshot | null>(null);
  const clockOffsetRef = useRef(0);
  const userId = user?.id ?? null;
  const isHost = user?.role === "host";

  const applyState = useCallback((next: SharedPlayerState, serverNowMs: number) => {
    clockOffsetRef.current = serverNowMs - Date.now();
    // Responses and socket pushes can overtake each other.
    setState((prev) => (prev && next.revision < prev.revision ? prev : next));
  }, []);

  // Live: snapshot over HTTP, then pushes over the player socket.
  useEffect(() => {
    if (!userId) {
      return;
    }
    let disposed = false;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let ping: number | undefined;
    let attempt = 0;

    const refresh = async () => {
      const res = await apiFetch<Snapshot>("/api/player");
      if (!disposed && res.ok) {
        applyState(res.data.state, res.data.serverNowMs);
        setTracks(res.data.tracks);
      }
      const shown = await apiFetch<ScreenSnapshot>("/api/screen");
      if (!disposed && shown.ok) setScreen(shown.data);
    };

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${window.location.host}/ws?scope=player`);
      socket.onopen = () => {
        attempt = 0;
        void refresh();
        ping = window.setInterval(() => socket?.send(JSON.stringify({ type: "ping" })), 25_000);
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as {
            type: string;
            payload: Partial<Snapshot>;
          };
          const { state: next, tracks: list, serverNowMs } = message.payload;
          if (message.type === "screen.updated") {
            setScreen((message.payload as { screen: ScreenSnapshot }).screen);
          } else if (message.type === "player.state.updated" && next && serverNowMs) {
            applyState(next, serverNowMs);
          } else if (message.type === "player.tracks.updated" && list) {
            setTracks(list);
          }
        } catch {
          // ignore malformed frames
        }
      };
      socket.onclose = () => {
        window.clearInterval(ping);
        if (!disposed) {
          retry = window.setTimeout(connect, BACKOFF_MS[Math.min(attempt++, 3)]);
        }
      };
    };

    void refresh();
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      window.clearInterval(ping);
      socket?.close();
      setState(null);
      setTracks([]);
    };
  }, [userId, applyState]);

  const currentPosition = useCallback(
    () => (state ? positionAt(state, Date.now() + clockOffsetRef.current) : 0),
    [state]
  );

  return useMemo<SharedPlayer>(() => {
    const failure = (messageKey: string, fallback: string): PlayerActionResult => {
      const text = defaultLocalizer.t(locale, messageKey);
      return { ok: false, error: text === messageKey ? fallback : text };
    };

    /** Runs a live request and applies whatever part of the player it returns. */
    const request = async (url: string, init: RequestInit): Promise<PlayerActionResult> => {
      const res: ApiResponse<Partial<Snapshot>> = await apiFetch(url, init);
      if (!res.ok) {
        return failure(res.error.messageKey, res.error.message);
      }
      if (res.data.state && res.data.serverNowMs) {
        applyState(res.data.state, res.data.serverNowMs);
      }
      if (res.data.tracks) {
        setTracks(res.data.tracks);
      }
      return DONE;
    };
    const post = (url: string, body: object, method = "POST") =>
      request(url, { method, body: JSON.stringify(body) });

    const canControl = Boolean(state && (isHost || state.guestControl));

    return {
      state: userId ? state : null,
      tracks,
      screen: userId ? screen : null,
      userId,
      isHost,
      canControl,
      isSpeaker: Boolean(userId && state?.speaker?.deviceId === deviceId),
      currentPosition,
      send: (command) => post("/api/player/control", command),
      claimSpeaker: () => post("/api/player/speaker", { deviceId }),
      releaseSpeaker: () => request("/api/player/speaker", { method: "DELETE" }),
      setGuestControl: (guestControl) => post("/api/player/settings", { guestControl }, "PUT"),
      report(report) {
        void post("/api/player/speaker/report", { deviceId, ...report });
      },
      uploadTrack(file) {
        const title = extractTitleFromFilename(file.name);
        return request(`/api/player/tracks/upload?title=${encodeURIComponent(title)}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
      },
      addUrlTrack: (url, title) => post("/api/player/tracks/url", { url, title }),
      removeTrack: (id) =>
        request(`/api/player/tracks/${encodeURIComponent(id)}`, { method: "DELETE" }),
      bindJam: (url, label) => post("/api/player/jam", { url, label }, "PUT"),
      clearJam: () => request("/api/player/jam", { method: "DELETE" }),
    };
  }, [
    applyState,
    currentPosition,
    deviceId,
    isHost,
    locale,
    screen,
    state,
    tracks,
    userId,
  ]);
}
