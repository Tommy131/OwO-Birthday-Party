/**
 * The award show after a drawing match: one slide per title, then the best drawing, the guess king
 * and the champion. Steps by itself, can be stepped or skipped, and never changes any result.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { DrawChainView, DrawGuessView, HeadlineAward } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { useGameAudioControls } from "@core/audio/gameAudioChannel";
import { GameAudioEngine } from "../audio/gameAudioEngine";
import { DrawingCanvas } from "./DrawingCanvas";

export const SLIDE_MS = 4200;
const CONFETTI = 40;

const HEADLINE_ICONS: Record<HeadlineAward, string> = {
  champion: "🏆",
  guess_king: "🔍",
  best_art: "🎨",
};

/** Fixed pseudo-random places, so a re-render does not shuffle the confetti. */
const place = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

type Slide =
  | { kind: "intro" }
  | { kind: "title"; index: number }
  | { kind: "headline"; index: number };

export function AwardsCeremony({
  locale,
  play,
  onClose,
}: {
  locale: SupportedLocale;
  play: DrawGuessView | DrawChainView;
  onClose: () => void;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const awards = play.awards!;
  // The champion is announced last, so the headline awards run in reverse.
  const headlines = useMemo(() => [...awards.headline].reverse(), [awards.headline]);
  const slides = useMemo<Slide[]>(
    () => [
      { kind: "intro" },
      ...awards.titles.map((_, index) => ({ kind: "title" as const, index })),
      ...headlines.map((_, index) => ({ kind: "headline" as const, index })),
    ],
    [awards.titles, headlines]
  );
  const [step, setStep] = useState(0);
  const last = step >= slides.length - 1;
  const slide = slides[Math.min(step, slides.length - 1)]!;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameAudioEngine | null>(null);
  const audio = useGameAudioControls();
  const sound = Boolean(audio && audio.sfxEnabled && !audio.muted);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The final slide stays up until somebody closes it.
  useEffect(() => {
    if (last) return;
    const id = window.setTimeout(() => setStep((s) => s + 1), SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [step, last]);

  useEffect(() => {
    if (!sound || step === 0) return;
    engineRef.current ??= new GameAudioEngine();
    engineRef.current.playSfx(slides[step]?.kind === "headline" ? "victory" : "card_flip");
  }, [step, slides, sound]);

  let body;
  if (slide.kind === "intro") {
    body = (
      <>
        <span className="awards__icon" aria-hidden="true">
          🎉
        </span>
        <h2 className="awards__headline">{t("games.awards.intro")}</h2>
      </>
    );
  } else if (slide.kind === "title") {
    const winner = awards.titles[slide.index]!;
    body = (
      <>
        <p className="awards__name">{winner.name}</p>
        <h2 className="awards__headline">{t(`games.awards.title.${winner.title}`)}</h2>
        <p className="awards__note">{t(`games.awards.note.${winner.title}`)}</p>
      </>
    );
  } else {
    const award = headlines[slide.index]!;
    const best =
      award.id === "best_art"
        ? (play.gallery?.entries.filter((e) => awards.bestEntryIds.includes(e.id)) ?? [])
        : [];
    body = (
      <>
        <span className="awards__icon" aria-hidden="true">
          {HEADLINE_ICONS[award.id]}
        </span>
        <p className="awards__note">{t(`games.awards.headline.${award.id}`)}</p>
        <h2 className="awards__headline">{award.names.join(" · ")}</h2>
        <p className="awards__note">
          {t(`games.awards.value.${award.id}`, { count: award.value })}
        </p>
        {best.slice(0, 2).map((entry) => (
          <div key={entry.id} className="awards__art">
            <DrawingCanvas
              locale={locale}
              strokes={entry.strokes}
              editable={false}
              compact
              ariaLabel={t("games.drawGuess.canvasAria", { name: entry.artistName ?? "" })}
            />
          </div>
        ))}
      </>
    );
  }

  return createPortal(
    <div
      ref={dialogRef}
      className="awards"
      role="dialog"
      aria-modal="true"
      aria-label={t("games.awards.label")}
      tabIndex={-1}
    >
      <div className="awards__confetti" aria-hidden="true">
        {Array.from({ length: CONFETTI }, (_, i) => (
          <i
            key={i}
            style={
              {
                "--x": `${place(i, 1) * 100}%`,
                "--d": `${place(i, 2) * 3}s`,
                "--t": `${2.5 + place(i, 3) * 2.5}s`,
                "--s": `${6 + place(i, 4) * 10}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div key={step} className="awards__slide" aria-live="polite">
        {body}
      </div>
      <div className="awards__controls">
        {last ? (
          <button type="button" className="party-btn party-btn--primary" onClick={onClose}>
            {t("games.awards.toSummary")}
          </button>
        ) : (
          <>
            <button type="button" className="party-btn" onClick={onClose}>
              {t("games.awards.skip")}
            </button>
            <button
              type="button"
              className="party-btn party-btn--primary"
              onClick={() => setStep((s) => s + 1)}
            >
              {t("games.awards.next")}
            </button>
          </>
        )}
      </div>
    </div>,
    document.fullscreenElement ?? document.body
  );
}
