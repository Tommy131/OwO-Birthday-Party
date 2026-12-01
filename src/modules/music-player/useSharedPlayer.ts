import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch, type ApiResponse } from "@app/apiClient";
import {
  extractTitleFromFilename,
  validateAudioUrl,
} from "@modules/music-player/domain/playlistLogic";
import {
  DEMO_TRACKS,
  applyDemoCommand,
  initialDemoState,
  isSpotifyJamUrl,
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
  demoMode,
  user,
  locale,
}: {
  demoMode: boolean;
  user: UserProfile | null;
  locale: SupportedLocale;
}): SharedPlayer {
  const [deviceId] = useState(loadDeviceId);
  const [state, setState] = useState<SharedPlayerState | null>(null);
  const [tracks, setTracks] = useState<SharedTrack[]>([]);
  const clockOffsetRef = useRef(0);
  const userId = user?.id ?? null;
  const isHost = user?.role === "host";

  const applyState = useCallback((next: SharedPlayerState, serverNowMs: number) => {
    clockOffsetRef.current = serverNowMs - Date.now();
    // Responses and socket pushes can overtake each other.
    setState((prev) => (prev && next.revision < prev.revision ? prev : next));
  }, []);

  // Demo: everything lives in memory.
  useEffect(() => {
    if (!demoMode) {
      return;
    }
    clockOffsetRef.current = 0;
    setState(initialDemoState(Date.now()));
    setTracks(DEMO_TRACKS);
    return () => setState(null);
  }, [demoMode]);

  // Live: snapshot over HTTP, then pushes over the player socket.
  useEffect(() => {
    if (demoMode || !userId) {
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
          if (message.type === "player.state.updated" && next && serverNowMs) {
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
  }, [demoMode, userId, applyState]);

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

    const patchDemo = (patch: (prev: SharedPlayerState) => Partial<SharedPlayerState>) => {
      setState((prev) =>
        prev
          ? {
              ...prev,
              positionSec: positionAt(prev, Date.now()),
              anchorMs: Date.now(),
              ...patch(prev),
              revision: prev.revision + 1,
            }
          : prev
      );
      return Promise.resolve(DONE);
    };

    const addDemoTrack = (title: string, url: string, source: SharedTrack["source"]) => {
      setTracks((prev) => [
        ...prev,
        {
          id: `demo-${Date.now()}-${prev.length}`,
          source,
          title,
          artist: user?.displayName ?? "Demo",
          url,
          addedByUserId: userId,
          addedByName: user?.displayName ?? null,
        },
      ]);
      return Promise.resolve(DONE);
    };

    const canControl = Boolean(state && (isHost || state.guestControl));

    return {
      state: demoMode || userId ? state : null,
      tracks,
      userId,
      isHost,
      canControl,
      isSpeaker: Boolean(userId && state?.speaker?.deviceId === deviceId),
      currentPosition,

      send(command) {
        if (!demoMode) {
          return post("/api/player/control", command);
        }
        if (!canControl) {
          return Promise.resolve(failure("player.controlForbidden", "Host only"));
        }
        setState((prev) =>
          prev ? applyDemoCommand(prev, command, tracks, Date.now()) : prev
        );
        return Promise.resolve(DONE);
      },
      claimSpeaker() {
        return demoMode
          ? patchDemo(() => ({
              speaker: { deviceId, userId: userId ?? "demo", name: user?.displayName ?? "Demo" },
            }))
          : post("/api/player/speaker", { deviceId });
      },
      releaseSpeaker() {
        return demoMode
          ? patchDemo(() => ({ speaker: null, isPlaying: false }))
          : request("/api/player/speaker", { method: "DELETE" });
      },
      setGuestControl(guestControl) {
        return demoMode
          ? patchDemo(() => ({ guestControl }))
          : post("/api/player/settings", { guestControl }, "PUT");
      },
      report(report) {
        if (!demoMode) {
          void post("/api/player/speaker/report", { deviceId, ...report });
          return;
        }
        setState((prev) => {
          if (!prev || prev.revision !== report.revision) {
            return prev;
          }
          if (report.endedTrackId === prev.trackId) {
            const command: PlayerCommand =
              prev.playMode === "loop_one"
                ? { action: "select", trackId: prev.trackId }
                : { action: "next" };
            return applyDemoCommand(prev, command, tracks, Date.now());
          }
          return { ...prev, durationSec: report.durationSec ?? prev.durationSec };
        });
      },
      uploadTrack(file) {
        const title = extractTitleFromFilename(file.name);
        if (demoMode) {
          return addDemoTrack(title, URL.createObjectURL(file), "upload");
        }
        return request(`/api/player/tracks/upload?title=${encodeURIComponent(title)}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
      },
      addUrlTrack(url, title) {
        if (!demoMode) {
          return post("/api/player/tracks/url", { url, title });
        }
        const check = validateAudioUrl(url);
        if (!check.ok) {
          return Promise.resolve(failure("music.invalidUrl", check.reason));
        }
        const fallback = extractTitleFromFilename(check.url.split("/").pop() || "Party Track");
        return addDemoTrack(title.trim() || fallback, check.url, "url");
      },
      removeTrack(id) {
        if (!demoMode) {
          return request(`/api/player/tracks/${encodeURIComponent(id)}`, { method: "DELETE" });
        }
        setTracks((prev) => prev.filter((track) => track.id !== id));
        return state?.trackId === id
          ? patchDemo(() => ({
              trackId: DEMO_TRACKS[0]!.id,
              positionSec: 0,
              durationSec: null,
            }))
          : Promise.resolve(DONE);
      },
      bindJam(url, label) {
        if (!demoMode) {
          return post("/api/player/jam", { url, label }, "PUT");
        }
        if (!isSpotifyJamUrl(url)) {
          return Promise.resolve(failure("spotify.invalidSessionUrl", "Invalid Jam link"));
        }
        return patchDemo(() => ({
          jam: {
            url: url.trim(),
            label: label.trim(),
            updatedByName: user?.displayName ?? "Demo",
            updatedAt: new Date().toISOString(),
          },
        }));
      },
      clearJam() {
        return demoMode
          ? patchDemo(() => ({ jam: null }))
          : request("/api/player/jam", { method: "DELETE" });
      },
    };
  }, [
    applyState,
    currentPosition,
    demoMode,
    deviceId,
    isHost,
    locale,
    state,
    tracks,
    user,
    userId,
  ]);
}
