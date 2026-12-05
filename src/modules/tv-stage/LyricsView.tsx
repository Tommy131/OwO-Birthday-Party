/**
 * The words of the song as a rolling column: the line being sung slides to the middle and fills
 * with colour as it goes by. The colour follows the pace of the line, from cool for slow ones to
 * warm for quick ones. Songs that time every word light up word by word. Untimed lyrics just roll
 * along with the song.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LyricLine, NowPlaying, TrackLyrics } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch } from "@app/apiClient";
import { Waveform } from "./Waveform";

/** A line followed by a long break is not sung that slowly. */
const MAX_LINE_MS = 7000;
const LAST_LINE_MS = 4000;

/** Index of the line being sung, or -1 before the first one. */
export function currentLine(lyrics: TrackLyrics, positionMs: number, durationMs: number): number {
  if (!lyrics.synced) {
    return Math.min(
      lyrics.lines.length - 1,
      Math.floor((positionMs / Math.max(1, durationMs)) * lyrics.lines.length)
    );
  }
  let index = -1;
  while (index + 1 < lyrics.lines.length && lyrics.lines[index + 1]!.atMs! <= positionMs) {
    index += 1;
  }
  return index;
}

function lineLength(lines: readonly LyricLine[], index: number): number {
  const from = lines[index]?.atMs ?? 0;
  const to = lines[index]?.endMs ?? lines[index + 1]?.atMs ?? from + LAST_LINE_MS;
  return Math.max(1, Math.min(MAX_LINE_MS, to - from));
}

/** How much of the line has been sung, 0 to 1. */
export function lineProgress(
  lines: readonly LyricLine[],
  index: number,
  positionMs: number
): number {
  const from = lines[index]?.atMs;
  if (from === null || from === undefined) return 0;
  return Math.max(0, Math.min(1, (positionMs - from) / lineLength(lines, index)));
}

/** How much of one word has been sung; it lasts until the next word or the line's end. */
export function wordProgress(
  lines: readonly LyricLine[],
  index: number,
  word: number,
  positionMs: number
): number {
  const line = lines[index];
  const from = line?.words?.[word]?.atMs;
  if (!line || from === undefined) return 0;
  const to = line.words![word + 1]?.atMs ?? (line.atMs ?? from) + lineLength(lines, index);
  return Math.max(0, Math.min(1, (positionMs - from) / Math.max(1, to - from)));
}

export type LinePace = "calm" | "bright" | "quick";

/** Letters per second; a Chinese character carries about as much as two letters. */
export function linePace(lines: readonly LyricLine[], index: number): LinePace {
  const text = lines[index]?.text ?? "";
  const weight = text.length + (text.match(/\p{Script=Han}/gu)?.length ?? 0);
  const perSecond = (weight * 1000) / lineLength(lines, index);
  return perSecond < 7 ? "calm" : perSecond < 13 ? "bright" : "quick";
}

function useLyrics(trackId: string): TrackLyrics | null {
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLyrics(null);
    void apiFetch<TrackLyrics>("/api/spotify/lyrics").then((res) => {
      if (!cancelled && res.ok && res.data.trackId === trackId) setLyrics(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [trackId]);
  return lyrics;
}

interface LyricsViewProps {
  locale: SupportedLocale;
  track: NowPlaying;
  /** The song's position right now, in milliseconds. */
  clock: () => number;
}

export function LyricsView({ locale, track, clock }: LyricsViewProps) {
  const lyrics = useLyrics(track.trackId);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const [at, setAt] = useState(-1);
  const windowRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLOListElement | null>(null);
  const sungRef = useRef<HTMLSpanElement | null>(null);

  // One loop per frame: the fill is written straight to the line, React only hears of new lines.
  useEffect(() => {
    if (!lyrics || lyrics.lines.length === 0) return;
    let frame = 0;
    const tick = () => {
      const position = clock();
      const index = currentLine(lyrics, position, track.durationMs);
      setAt(index);
      const sung = sungRef.current;
      const words = sung?.querySelectorAll<HTMLElement>(".screen-lyrics__word");
      if (words && words.length > 0) {
        words.forEach((word, i) => {
          const done = wordProgress(lyrics.lines, index, i, position);
          word.style.setProperty("--sung", `${(done * 100).toFixed(1)}%`);
          word.classList.toggle("screen-lyrics__word--now", done > 0 && done < 1);
        });
      } else {
        sung?.style.setProperty(
          "--sung",
          `${(lineProgress(lyrics.lines, index, position) * 100).toFixed(1)}%`
        );
      }
      frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, [lyrics, clock, track.durationMs]);

  // The column rolls until the current line sits in the middle, also after a resize.
  useLayoutEffect(() => {
    const frame = windowRef.current;
    const list = listRef.current;
    if (!frame || !list) return;
    const centre = () => {
      const line = list.children[Math.max(0, at)] as HTMLElement | undefined;
      if (!line) return;
      const offset = frame.clientHeight / 2 - (line.offsetTop + line.offsetHeight / 2);
      list.style.transform = `translateY(${Math.round(offset)}px)`;
    };
    centre();
    const observer = new ResizeObserver(centre);
    observer.observe(frame);
    // The list itself grows when the sung line takes its larger size or fonts arrive.
    observer.observe(list);
    return () => observer.disconnect();
  }, [at, lyrics]);

  const wave = (variant: "stage" | "corner") => (
    <Waveform seed={track.trackId} playing={track.playing} clock={clock} variant={variant} />
  );
  // Without words the wave takes their place; while they load, too.
  if (!lyrics || lyrics.lines.length === 0) {
    return (
      <div className="screen-lyrics screen-lyrics--wave">
        {wave("stage")}
        {lyrics ? (
          <p className="party-muted party-caption screen-lyrics__source">
            {t("nowPlaying.noLyrics")}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="screen-lyrics">
      <div className="screen-lyrics__window" ref={windowRef}>
        <ol ref={listRef} aria-label={t("nowPlaying.lyrics")}>
          {lyrics.lines.map((line, index) => {
            const current = lyrics.synced && index === at;
            const near = Math.min(3, Math.abs(index - Math.max(0, at)));
            const text = line.text || "♪";
            return (
              <li
                key={index}
                className={
                  current
                    ? `screen-lyrics__now screen-lyrics__now--${linePace(lyrics.lines, index)} screen-lyrics__tone-${index % 2}`
                    : `screen-lyrics__line--${near}`
                }
                aria-current={current ? "true" : undefined}
              >
                {current && line.words ? (
                  <span className="screen-lyrics__words" ref={sungRef}>
                    {line.words.map((word, i) => (
                      <span key={i} className="screen-lyrics__sung screen-lyrics__word">
                        {word.text}
                      </span>
                    ))}
                  </span>
                ) : current ? (
                  <span className="screen-lyrics__sung" ref={sungRef}>
                    {text}
                  </span>
                ) : (
                  text
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <span className="party-caption party-muted screen-lyrics__source">
        {t("nowPlaying.lyricsFrom")}
      </span>
      {/* A small one in the card's corner, outside the space the words use. */}
      {wave("corner")}
    </div>
  );
}
