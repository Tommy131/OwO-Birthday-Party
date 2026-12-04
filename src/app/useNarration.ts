/**
 * Reads a match aloud on this device in one language: every new public announcement at once, and
 * the post-match report after whatever is being said.
 */
import { useEffect, useRef } from "react";
import type { GameView } from "@domain/gameViews";
import { spokenParts } from "@domain/narration";
import type { SupportedLocale } from "@domain/types";
import { say, stopVoice, type SpokenSegment } from "@core/audio/voicePlayer";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiSend } from "./apiClient";

interface Options {
  roomCode: string;
  game: GameView | null;
  locale: SupportedLocale;
  active: boolean;
}

async function fetchSegments(body: object): Promise<SpokenSegment[] | null> {
  const res = await apiSend<{ segments: SpokenSegment[] }>("/api/voice/clips", "POST", body);
  return res.ok ? res.data.segments : null;
}

export function useNarration({ roomCode, game, locale, active }: Options): void {
  const parts = game ? spokenParts(game) : [];
  const gameRef = useRef(parts);
  gameRef.current = parts;
  const gameId = game?.gameId ?? null;
  const cue = active && gameId ? `${gameId}:${locale}:${JSON.stringify(parts)}` : null;
  const report = active && game?.stage === "finished" ? (game.reports[locale] ?? null) : null;

  useEffect(() => {
    if (!cue || !gameId) return;
    let cancelled = false;
    void (async () => {
      const segments = await fetchSegments({ kind: "game", roomCode, gameId, locale });
      if (cancelled) return;
      // Without the server's answer the browser voice reads the same sentences.
      say(
        segments ??
          gameRef.current.map((part) => ({
            text:
              "text" in part
                ? defaultLocalizer.pick(part.text, locale)
                : defaultLocalizer.t(locale, part.key, part.params),
            url: null,
          })),
        locale
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [cue, gameId, roomCode, locale]);

  useEffect(() => {
    if (!report || !gameId) return;
    let cancelled = false;
    void (async () => {
      const segments = await fetchSegments({ kind: "report", roomCode, gameId, locale });
      if (!cancelled) say(segments ?? [{ text: report, url: null }], locale, { after: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [report, gameId, roomCode, locale]);

  // Switching off, being muted or leaving the page ends the sentence.
  useEffect(() => {
    if (!active) return;
    return stopVoice;
  }, [active]);
}
